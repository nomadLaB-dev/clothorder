-- 変更依頼のキャンセル料（enum・列制約・急な退所の自動フラグ・approve_request 拡張・update_request_cancellation_fee）のテスト
begin;
select no_plan();

create function pg_temp.jd(n int) returns date language sql stable
as $$ select (now() at time zone 'Asia/Tokyo')::date + n $$;

delete from public.leftovers;
delete from public.residents;
delete from public.audit_logs;

-- ------------------------------------------------------------
-- 準備
-- ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test'),
  ('00000000-0000-0000-0000-000000000006', 'inactive@example.test');

insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-000000000001', 'オーナー',       'owner',    true),
  ('00000000-0000-0000-0000-000000000002', '介護施設',       'facility', true),
  ('00000000-0000-0000-0000-000000000004', '厨房',           'kitchen',  true),
  ('00000000-0000-0000-0000-000000000006', '無効なユーザー', 'kitchen',  false);

insert into public.staff (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000005a1', '職員 A', true);

create temp table pj (k text primary key, j jsonb not null);
grant select on pj to authenticated;

insert into pj (k, j)
select 'basic', jsonb_build_object(
  'staple_cooking_type_id', (select id from public.cooking_types where name = '普通'),
  'staple_portion_size_id', (select id from public.portion_sizes where name = '普通'),
  'side_form_id',           (select id from public.side_forms where name = '普通'),
  'soup_form_id',           (select id from public.soup_forms where name = '具あり')
);

create temp table ids (k text primary key, id uuid not null);
grant select, insert on ids to authenticated;

-- 入所中の利用者 3 名（1: 通常の依頼・承認テスト用、2: 急な退所用、3: 通常退所用）
insert into ids (k, id) values
  ('res_main', private.admit_resident('山田 太郎', null, 1, 101, pg_temp.jd(-30), 'asa', (select j from pj where k = 'basic'), '{"status":"none"}'::jsonb)),
  ('res_urgent_dc', private.admit_resident('急退 花子', null, 1, 102, pg_temp.jd(-30), 'asa', (select j from pj where k = 'basic'), '{"status":"none"}'::jsonb)),
  ('res_normal_dc', private.admit_resident('通常 次郎', null, 1, 103, pg_temp.jd(-30), 'asa', (select j from pj where k = 'basic'), '{"status":"none"}'::jsonb));

-- ------------------------------------------------------------
-- 1. Enum・インデックス・内部ヘルパーの権限確認
-- ------------------------------------------------------------
select is(
  (select array_agg(e::text order by e) from unnest(enum_range(null::public.cancellation_fee_status)) e),
  array['checking', 'none', 'incurred'],
  'cancellation_fee_status enum は checking / none / incurred を持つ'
);

select has_index('public', 'requests', 'requests_cancellation_fee_idx', '部分インデックス requests_cancellation_fee_idx が存在する');

-- ------------------------------------------------------------
-- 2. 急な退所（past_second + auto_applied）の自動フラグ付け
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 急な退所（当日 = past_second）
insert into ids (k, id)
select 'req_urgent_discharge', public.submit_request(
  'discharge', (select id from ids where k = 'res_urgent_dc'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  null, null, pg_temp.jd(0), 'yoru', jsonb_build_object('time', '18:00'), '緊急入院'
);

select is(
  (select status::text || '/' || auto_applied::text || '/' || deadline_status || '/' || coalesce(cancellation_fee_status::text, 'NULL')
     from public.requests where id = (select id from ids where k = 'req_urgent_discharge')),
  'approved/true/past_second/checking',
  '2 段目の締切を過ぎた自動反映の退所は cancellation_fee_status = checking が自動で付く'
);
select ok(
  (select cancellation_fee_updated_at is not null and cancellation_fee_updated_by is null
     and cancellation_fee_meals is null and cancellation_fee_yen is null and cancellation_fee_note is null
     from public.requests where id = (select id from ids where k = 'req_urgent_discharge')),
  '自動フラグ時は updated_at が入り、updated_by・食数・金額・メモは null'
);

-- 通常の退所（30 日後 = normal）
insert into ids (k, id)
select 'req_normal_discharge', public.submit_request(
  'discharge', (select id from ids where k = 'res_normal_dc'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  null, null, pg_temp.jd(30), 'yoru', jsonb_build_object('time', '18:00'), '予定退所'
);

select ok(
  (select deadline_status = 'normal' and cancellation_fee_status is null and cancellation_fee_updated_at is null
     from public.requests where id = (select id from ids where k = 'req_normal_discharge')),
  '締切内の退所には自動フラグが付かない'
);

-- 急な入所（当日 = past_second だが discharge ではない）
select lives_ok($$select public.submit_new_resident(
  '急入', '三郎', null, null, date '1945-01-01', 1, 104, pg_temp.jd(0), time '12:00',
  (select j from pj where k = 'basic'), '{"status":"none"}'::jsonb,
  '00000000-0000-0000-0000-0000000005a1'::uuid, null
)$$, '当日の新規入所は登録できる');

select ok(
  (select cancellation_fee_status is null and cancellation_fee_updated_at is null
     from public.requests where kind = 'admission' limit 1),
  '急な入所にはキャンセル料の自動フラグが付かない'
);

-- 急な欠食（当日 = past_second、承認待ち）
insert into ids (k, id)
select 'req_cancel_1', public.submit_request(
  'cancellation', (select id from ids where k = 'res_main'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(0), 'hiru', pg_temp.jd(0), 'yoru', '{}'::jsonb, '通院'
);

select ok(
  (select status = 'pending' and deadline_status = 'past_second' and cancellation_fee_status is null
     from public.requests where id = (select id from ids where k = 'req_cancel_1')),
  '承認待ちの急な欠食は承認前には cancellation_fee_status が null のまま'
);

-- 追加の承認待ち依頼をいくつか用意
insert into ids (k, id)
select 'req_cancel_2', public.submit_request(
  'cancellation', (select id from ids where k = 'res_main'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(2), 'asa', pg_temp.jd(2), 'yoru', '{}'::jsonb, '外泊 1'
);

insert into ids (k, id)
select 'req_cancel_3', public.submit_request(
  'cancellation', (select id from ids where k = 'res_main'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(3), 'asa', pg_temp.jd(3), 'yoru', '{}'::jsonb, '外泊 2'
);

insert into ids (k, id)
select 'req_cancel_4', public.submit_request(
  'cancellation', (select id from ids where k = 'res_main'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(4), 'asa', pg_temp.jd(4), 'yoru', '{}'::jsonb, '外泊 3'
);

insert into ids (k, id)
select 'req_cancel_5', public.submit_request(
  'cancellation', (select id from ids where k = 'res_main'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(5), 'asa', pg_temp.jd(5), 'yoru', '{}'::jsonb, '外泊 4'
);

insert into ids (k, id)
select 'req_pending_keep', public.submit_request(
  'cancellation', (select id from ids where k = 'res_main'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(10), 'asa', pg_temp.jd(10), 'yoru', '{}'::jsonb, '承認待ちのまま'
);

insert into ids (k, id)
select 'req_to_withdraw', public.submit_request(
  'cancellation', (select id from ids where k = 'res_main'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(11), 'asa', pg_temp.jd(11), 'yoru', '{}'::jsonb, '取り下げ用'
);
select lives_ok($$select public.withdraw_request((select id from ids where k = 'req_to_withdraw'))$$, '取り下げ済み依頼を作成');

insert into ids (k, id)
select 'req_to_reject', public.submit_request(
  'cancellation', (select id from ids where k = 'res_main'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(12), 'asa', pg_temp.jd(12), 'yoru', '{}'::jsonb, '否認用'
);

-- 介護施設は直接更新・承認・キャンセル料更新・内部ヘルパー呼び出しができない
select throws_ok($$update public.requests set cancellation_fee_status = 'none' where id = (select id from ids where k = 'req_urgent_discharge')$$,
  '42501', null, '介護施設は requests.cancellation_fee_status を直接 UPDATE できない');
select throws_ok($$select public.approve_request((select id from ids where k = 'req_cancel_1'), 'incurred', 2, 1000, 'メモ')$$,
  '42501', null, '介護施設は approve_request を実行できない');
select throws_ok($$select public.update_request_cancellation_fee((select id from ids where k = 'req_urgent_discharge'), 'none')$$,
  '42501', null, '介護施設は update_request_cancellation_fee を実行できない');
select throws_ok($$select * from private.normalize_cancellation_fee('none', null, null, null)$$,
  '42501', null, 'authenticated は private.normalize_cancellation_fee を直接呼べない');
reset role;

-- ------------------------------------------------------------
-- 3. approve_request の後方互換・キャンセル料付き承認・バリデーション
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 否認済み依頼を準備（reject_request の後方互換も同時に確認）
select lives_ok($$select public.reject_request((select id from ids where k = 'req_to_reject'), '既存テスト互換')$$, 'reject_request は引き続き動作する');

-- 3-1. 既存 1 引数呼び出し（後方互換）
select lives_ok($$select public.approve_request((select id from ids where k = 'req_cancel_1'))$$, '1 引数の approve_request(uuid) が後方互換で動作する');
select ok(
  (select status = 'approved' and reviewed_by = '00000000-0000-0000-0000-000000000004'::uuid
     and cancellation_fee_status is null and cancellation_fee_meals is null
     and cancellation_fee_yen is null and cancellation_fee_note is null
     and cancellation_fee_updated_by is null and cancellation_fee_updated_at is null
     from public.requests where id = (select id from ids where k = 'req_cancel_1')),
  '1 引数承認ではキャンセル料列はすべて null のまま'
);

-- 3-2. 承認時のバリデーションエラーはロールバックされ、依頼は pending のまま
select throws_ok(
  $$select public.approve_request((select id from ids where k = 'req_cancel_2'), 'incurred', 0, 500, null)$$,
  '23514', 'キャンセル料の対象食数は、1〜100 の範囲で指定してください',
  'approve_request: 食数 0 は拒否される'
);
select throws_ok(
  $$select public.approve_request((select id from ids where k = 'req_cancel_2'), 'incurred', 101, 500, null)$$,
  '23514', 'キャンセル料の対象食数は、1〜100 の範囲で指定してください',
  'approve_request: 食数 101 は拒否される'
);
select throws_ok(
  $$select public.approve_request((select id from ids where k = 'req_cancel_2'), 'incurred', 2, -1, null)$$,
  '23514', 'キャンセル料（円）は、0〜1000000 の範囲で指定してください',
  'approve_request: 金額 -1 は拒否される'
);
select throws_ok(
  $$select public.approve_request((select id from ids where k = 'req_cancel_2'), 'incurred', 2, 1000001, null)$$,
  '23514', 'キャンセル料（円）は、0〜1000000 の範囲で指定してください',
  'approve_request: 金額 1000001 は拒否される'
);
select throws_ok(
  $$select public.approve_request((select id from ids where k = 'req_cancel_2'), 'checking', null, null, repeat('あ', 1001))$$,
  '23514', 'キャンセル料メモが長すぎます（1000 文字までです）',
  'approve_request: メモ 1001 文字は拒否される'
);
select is(
  (select status::text from public.requests where id = (select id from ids where k = 'req_cancel_2')),
  'pending',
  'キャンセル料の検証で失敗した依頼は pending のまま（反映もロールバック）'
);

-- 3-3. checking で承認（余分な meals/yen は null に正規化、note は前後トリム）
select lives_ok(
  $$select public.approve_request((select id from ids where k = 'req_cancel_2'), 'checking', 3, 1500, '  業者確認中  ')$$,
  'checking で承認できる'
);
select is(
  (select cancellation_fee_status::text || '/' || coalesce(cancellation_fee_meals::text, 'NULL') || '/' || coalesce(cancellation_fee_yen::text, 'NULL') || '/' || coalesce(cancellation_fee_note, 'NULL')
     from public.requests where id = (select id from ids where k = 'req_cancel_2')),
  'checking/NULL/NULL/業者確認中',
  'checking では meals/yen が null に正規化され、note がトリムされる'
);
select ok(
  (select cancellation_fee_updated_by = '00000000-0000-0000-0000-000000000004'::uuid and cancellation_fee_updated_at is not null
     from public.requests where id = (select id from ids where k = 'req_cancel_2')),
  'checking 承認で updated_by / updated_at が記録される'
);

-- 3-4. none で承認（空白のみの note は null に正規化）
select lives_ok(
  $$select public.approve_request((select id from ids where k = 'req_cancel_3'), 'none', 1, 500, '   ')$$,
  'none で承認できる'
);
select is(
  (select cancellation_fee_status::text || '/' || coalesce(cancellation_fee_meals::text, 'NULL') || '/' || coalesce(cancellation_fee_yen::text, 'NULL') || '/' || coalesce(cancellation_fee_note, 'NULL')
     from public.requests where id = (select id from ids where k = 'req_cancel_3')),
  'none/NULL/NULL/NULL',
  'none では meals/yen が null、空白メモも null に正規化される'
);

-- 3-5. incurred で承認（食数・金額・メモつき）
select lives_ok(
  $$select public.approve_request((select id from ids where k = 'req_cancel_4'), 'incurred', 3, 1800, ' 昼・夕・翌朝 ') $$,
  'incurred で食数・金額・メモ付き承認できる'
);
select is(
  (select cancellation_fee_status::text || '/' || cancellation_fee_meals::text || '/' || cancellation_fee_yen::text || '/' || cancellation_fee_note
     from public.requests where id = (select id from ids where k = 'req_cancel_4')),
  'incurred/3/1800/昼・夕・翌朝',
  'incurred の食数・金額・メモが保存される'
);

-- 3-6. incurred で食数・金額・メモすべて null も許可される
select lives_ok(
  $$select public.approve_request((select id from ids where k = 'req_cancel_5'), 'incurred', null, null, null)$$,
  'incurred で食数・金額・メモがすべて null でも承認できる'
);
select ok(
  (select cancellation_fee_status = 'incurred' and cancellation_fee_meals is null and cancellation_fee_yen is null and cancellation_fee_note is null
     from public.requests where id = (select id from ids where k = 'req_cancel_5')),
  'incurred の null 値がそのまま保存される'
);

-- ------------------------------------------------------------
-- 4. update_request_cancellation_fee のテスト
-- ------------------------------------------------------------

-- 4-1. 承認済みでない依頼・存在しない依頼は拒否
select throws_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_pending_keep'), 'checking')$$,
  '23514', '承認済みの依頼だけキャンセル料を更新できます',
  'pending の依頼はキャンセル料を更新できない'
);
select throws_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_to_reject'), 'none')$$,
  '23514', '承認済みの依頼だけキャンセル料を更新できます',
  'rejected の依頼はキャンセル料を更新できない'
);
select throws_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_to_withdraw'), 'none')$$,
  '23514', '承認済みの依頼だけキャンセル料を更新できます',
  'withdrawn の依頼はキャンセル料を更新できない'
);
select throws_ok(
  $$select public.update_request_cancellation_fee(gen_random_uuid(), 'none')$$,
  'P0002', '依頼が見つかりません',
  '存在しない依頼は P0002 を返す'
);

-- 4-2. 急な退所（自動反映・承認済み・checking）を incurred に更新
select lives_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_urgent_discharge'), 'incurred', 1, 0, '0円処理（食数のみ記録）')$$,
  '急な退所のキャンセル料を incurred（境界値: 食数 1・金額 0）に更新できる'
);
select is(
  (select cancellation_fee_status::text || '/' || cancellation_fee_meals::text || '/' || cancellation_fee_yen::text || '/' || cancellation_fee_note
     from public.requests where id = (select id from ids where k = 'req_urgent_discharge')),
  'incurred/1/0/0円処理（食数のみ記録）',
  '更新された値（境界値下限）が保存される'
);
select is(
  (select cancellation_fee_updated_by from public.requests where id = (select id from ids where k = 'req_urgent_discharge')),
  '00000000-0000-0000-0000-000000000004'::uuid,
  '厨房の更新で cancellation_fee_updated_by が記録される'
);

-- 4-3. 境界値上限（食数 100・金額 1000000・メモ 1000 文字）
select lives_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_urgent_discharge'), 'incurred', 100, 1000000, repeat('あ', 1000))$$,
  '境界値上限（食数 100・金額 1000000・メモ 1000 文字）が許可される'
);

-- 4-4. バリデーションエラー
select throws_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_urgent_discharge'), 'incurred', 0, null, null)$$,
  '23514', 'キャンセル料の対象食数は、1〜100 の範囲で指定してください',
  'update_request_cancellation_fee: 食数 0 は拒否される'
);
select throws_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_urgent_discharge'), 'incurred', 101, null, null)$$,
  '23514', 'キャンセル料の対象食数は、1〜100 の範囲で指定してください',
  'update_request_cancellation_fee: 食数 101 は拒否される'
);
select throws_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_urgent_discharge'), 'incurred', null, -1, null)$$,
  '23514', 'キャンセル料（円）は、0〜1000000 の範囲で指定してください',
  'update_request_cancellation_fee: 金額 -1 は拒否される'
);
select throws_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_urgent_discharge'), 'incurred', null, 1000001, null)$$,
  '23514', 'キャンセル料（円）は、0〜1000000 の範囲で指定してください',
  'update_request_cancellation_fee: 金額 1000001 は拒否される'
);
select throws_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_urgent_discharge'), 'none', null, null, repeat('い', 1001))$$,
  '23514', 'キャンセル料メモが長すぎます（1000 文字までです）',
  'update_request_cancellation_fee: メモ 1001 文字は拒否される'
);

-- 4-5. incurred -> none への更新で meals/yen がクリアされ、note は保持される
select lives_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_urgent_discharge'), 'none', 5, 2500, '免除になった')$$,
  'incurred から none へ更新できる'
);
select is(
  (select cancellation_fee_status::text || '/' || coalesce(cancellation_fee_meals::text, 'NULL') || '/' || coalesce(cancellation_fee_yen::text, 'NULL') || '/' || cancellation_fee_note
     from public.requests where id = (select id from ids where k = 'req_urgent_discharge')),
  'none/NULL/NULL/免除になった',
  'none への更新で食数・金額が null にクリアされ、メモは残る'
);

-- 4-6. null（未設定）へのクリア
select lives_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_urgent_discharge'), null, 5, 2500, '消えるメモ')$$,
  'status = null でキャンセル料を未設定にクリアできる'
);
select ok(
  (select cancellation_fee_status is null and cancellation_fee_meals is null
     and cancellation_fee_yen is null and cancellation_fee_note is null
     and cancellation_fee_updated_by is null and cancellation_fee_updated_at is null
     from public.requests where id = (select id from ids where k = 'req_urgent_discharge')),
  'status = null への更新ですべてのキャンセル料列が null になる'
);
reset role;

-- ------------------------------------------------------------
-- 5. owner 権限・監査ログ・無効ユーザー・匿名ユーザー
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

select lives_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_cancel_1'), 'incurred', 2, 1200, 'オーナー確定')$$,
  'owner も update_request_cancellation_fee を実行できる'
);
select is(
  (select cancellation_fee_updated_by from public.requests where id = (select id from ids where k = 'req_cancel_1')),
  '00000000-0000-0000-0000-000000000001'::uuid,
  'owner の更新で updated_by に owner の id が記録される'
);
select ok(
  (select count(*) >= 1 from public.audit_logs
    where table_name = 'requests' and action = 'UPDATE'
      and record_id = (select id from ids where k = 'req_cancel_1')
      and actor_id = '00000000-0000-0000-0000-000000000001'::uuid
      and new_data ->> 'cancellation_fee_status' = 'incurred'
      and (new_data ->> 'cancellation_fee_yen')::int = 1200),
  'キャンセル料の更新が audit_logs に自動記録される'
);
reset role;

-- 無効ユーザー
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000006', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok(
  $$select public.update_request_cancellation_fee((select id from ids where k = 'req_cancel_1'), 'none')$$,
  '42501', null, '無効化されたユーザーは update_request_cancellation_fee を実行できない'
);
reset role;

-- 匿名ユーザー
set local role anon;
select throws_ok(
  $$select public.approve_request(gen_random_uuid(), 'none')$$,
  '42501', null, '匿名ユーザーは approve_request を実行できない'
);
select throws_ok(
  $$select public.update_request_cancellation_fee(gen_random_uuid(), 'none')$$,
  '42501', null, '匿名ユーザーは update_request_cancellation_fee を実行できない'
);
reset role;

-- ------------------------------------------------------------
-- 6. テーブル CHECK 制約の直接検証（postgres ロール）
-- ------------------------------------------------------------
select throws_ok(
  $$update public.requests set cancellation_fee_status = null, cancellation_fee_meals = 1, cancellation_fee_yen = null, cancellation_fee_note = null where id = (select id from ids where k = 'req_cancel_1')$$,
  '23514', null, 'CHECK: status が null で meals 非 null は不可'
);
select throws_ok(
  $$update public.requests set cancellation_fee_status = null, cancellation_fee_meals = null, cancellation_fee_yen = 100, cancellation_fee_note = null where id = (select id from ids where k = 'req_cancel_1')$$,
  '23514', null, 'CHECK: status が null で yen 非 null は不可'
);
select throws_ok(
  $$update public.requests set cancellation_fee_status = null, cancellation_fee_meals = null, cancellation_fee_yen = null, cancellation_fee_note = 'x' where id = (select id from ids where k = 'req_cancel_1')$$,
  '23514', null, 'CHECK: status が null で note 非 null は不可'
);
select throws_ok(
  $$update public.requests set cancellation_fee_status = 'checking', cancellation_fee_meals = 1, cancellation_fee_yen = null where id = (select id from ids where k = 'req_cancel_1')$$,
  '23514', null, 'CHECK: status = checking で meals 非 null は不可'
);
select throws_ok(
  $$update public.requests set cancellation_fee_status = 'none', cancellation_fee_meals = null, cancellation_fee_yen = 0 where id = (select id from ids where k = 'req_cancel_1')$$,
  '23514', null, 'CHECK: status = none で yen 非 null は不可'
);
select throws_ok(
  $$update public.requests set cancellation_fee_status = 'incurred', cancellation_fee_meals = 0 where id = (select id from ids where k = 'req_cancel_1')$$,
  '23514', null, 'CHECK: meals = 0 は不可'
);
select throws_ok(
  $$update public.requests set cancellation_fee_status = 'incurred', cancellation_fee_yen = -1 where id = (select id from ids where k = 'req_cancel_1')$$,
  '23514', null, 'CHECK: yen = -1 は不可'
);
select throws_ok(
  $$update public.requests set cancellation_fee_status = 'incurred', cancellation_fee_note = repeat('あ', 1001) where id = (select id from ids where k = 'req_cancel_1')$$,
  '23514', null, 'CHECK: note 1001 文字は不可'
);

select * from finish();
rollback;
