-- 依頼 → 承認 のテスト（食箋に関わる変更は、必ず、この流れを通る）
begin;
select no_plan();

-- jd(n) = 今日（JST）の n 日後。DB の「過去日の拒否」と同じ基準（now() は、トランザクション中は固定）。
-- 依頼の対象日は、今日より前だと受け付けられないので、固定の日付ではなく、これで作る。
create function pg_temp.jd(n int) returns date language sql stable
as $$ select (now() at time zone 'Asia/Tokyo')::date + n $$;

-- このテストと関係のないデータ（開発用の利用者など）を、取り除く。
-- 余り（使った記録が、利用者を参照する）→ 利用者の順に、消す。テストの最後に、ロールバックされる。
delete from public.leftovers;
delete from public.residents;

-- ------------------------------------------------------------
-- 準備
-- ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner1@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test'),
  ('00000000-0000-0000-0000-000000000006', 'inactive@example.test');

insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-000000000001', 'オーナー', 'owner', true),
  ('00000000-0000-0000-0000-000000000002', '介護施設',   'facility', true),
  ('00000000-0000-0000-0000-000000000004', '厨房',       'kitchen', true),
  ('00000000-0000-0000-0000-000000000006', '無効なユーザー', 'owner', false);

-- 依頼元の職員（有効 1 人・無効 1 人）
insert into public.staff (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000005a1', '職員 A', true),
  ('00000000-0000-0000-0000-0000000005a2', '職員 退職', false);

create temp table pj (k text primary key, j jsonb not null);
create temp table aj (k text primary key, j jsonb not null);
create temp table oj (k text primary key, j jsonb not null);
grant select on pj, aj, oj to authenticated;

insert into pj (k, j)
select k, j from (
  select
    (select id from public.cooking_types where name = '普通')     as ct_normal,
    (select id from public.cooking_types where name = '軟飯')     as ct_soft,
    (select id from public.cooking_types where name = '粥')       as ct_porridge,
    (select id from public.portion_sizes where name = '少なめ')   as ps_small,
    (select id from public.portion_sizes where name = '普通')     as ps_normal,
    (select id from public.side_forms where name = '普通')        as sf_normal,
    (select id from public.side_forms where name = 'きざみ')      as sf_kizami,
    (select id from public.soup_forms where name = '具あり')      as sp_gu
) m, lateral (values
  ('basic',  jsonb_build_object('staple_cooking_type_id', ct_soft, 'staple_portion_size_id', ps_normal, 'side_form_id', sf_normal, 'soup_form_id', sp_gu)),
  ('porridge', jsonb_build_object('staple_cooking_type_id', ct_porridge, 'staple_portion_size_id', ps_small, 'side_form_id', sf_kizami, 'soup_form_id', sp_gu)),
  ('no_cooking', jsonb_build_object('staple_portion_size_id', ps_normal, 'side_form_id', sf_normal, 'soup_form_id', sp_gu))
) as v(k, j);

insert into aj (k, j)
select k, j from (
  select
    (select id from public.allergens where name = '卵')   as al_egg,
    (select id from public.allergens where name = 'えび') as al_shrimp
) a, lateral (values
  ('none',    jsonb_build_object('status', 'none')),
  ('present', jsonb_build_object('status', 'present', 'allergen_ids', jsonb_build_array(al_egg), 'note', '加熱すれば可')),
  ('present_empty', jsonb_build_object('status', 'present')),
  ('inactive', jsonb_build_object('status', 'present', 'allergen_ids', jsonb_build_array(al_shrimp)))
) as v(k, j);

insert into oj (k, j)
select k, j from (
  select
    (select id from public.cooking_types where name = '軟飯') as ct_soft,
    (select id from public.side_forms where name = 'きざみ') as sf_kizami,
    (select id from public.soup_forms where name = '具あり') as sp_gu
) o, lateral (values
  ('side_kizami', jsonb_build_object('profile', jsonb_set((select j from pj where k = 'basic'), '{side_form_id}', to_jsonb(sf_kizami)))),
  ('rice_without_portion', jsonb_build_object('profile', jsonb_build_object('staple_cooking_type_id', ct_soft, 'side_form_id', sf_kizami, 'soup_form_id', sp_gu))),
  ('empty', '{}'::jsonb)
) as v(k, j);

update public.allergens set is_active = false
where name = 'えび';

-- 既に入所中の利用者 E（2026-12-01 の朝から、軟飯・普通）
select private.admit_resident('E 既存', null, null, '201', date '2026-12-01', 'asa',
  (select j from pj where k = 'basic'), (select j from aj where k = 'none'));

-- ------------------------------------------------------------
-- 締切の判定（既定の設定: 5 日前・2 日前・15 時）
--   対象日 2026-12-10: 5 日前 15:00 JST = 12/05 06:00Z、2 日前 15:00 JST = 12/08 06:00Z
-- ------------------------------------------------------------
select is((select string_agg(days_before || '/' || hour, ',' order by stage) from public.deadline_rules),
  '5/15,2/15', '【既定値】締切の設定は、これまでの値（1 段目 5 日前・2 段目 2 日前・15 時）');
select is(private.deadline_status(date '2026-12-10', timestamptz '2026-12-05 06:00:00+00'), 'normal', '1 段目の 15:00 ちょうどは、まだ間に合う');
select is(private.deadline_status(date '2026-12-10', timestamptz '2026-12-05 06:00:00.001+00'), 'past_first', '1 段目の 15:00 を過ぎると、警告（1 段目）');
select is(private.deadline_status(date '2026-12-10', timestamptz '2026-12-08 06:00:00+00'), 'past_first', '2 段目の 15:00 ちょうどは、1 段目の警告のまま');
select is(private.deadline_status(date '2026-12-10', timestamptz '2026-12-08 06:00:00.001+00'), 'past_second', '2 段目の 15:00 を過ぎると、警告（2 段目）');
select is(private.deadline_status(null, now()), 'normal', '対象日がない依頼（アレルギーの変更）は、警告なし');

-- ------------------------------------------------------------
-- 締切の設定を変えたとき（7 日前・3 日前・9 時）
--   7 日前 9:00 JST = 12/03 00:00Z、3 日前 9:00 JST = 12/07 00:00Z
-- ------------------------------------------------------------
update public.deadline_rules set days_before = case stage when 1 then 7 else 3 end, hour = 9;
select is(private.deadline_status(date '2026-12-10', timestamptz '2026-12-03 00:00:00+00'), 'normal', '【設定変更】7 日前の 9:00 ちょうどは、まだ間に合う');
select is(private.deadline_status(date '2026-12-10', timestamptz '2026-12-03 00:00:00.001+00'), 'past_first', '【設定変更】7 日前の 9:00 を過ぎると、1 段目');
select is(private.deadline_status(date '2026-12-10', timestamptz '2026-12-07 00:00:00+00'), 'past_first', '【設定変更】3 日前の 9:00 ちょうどは、1 段目のまま');
select is(private.deadline_status(date '2026-12-10', timestamptz '2026-12-07 00:00:00.001+00'), 'past_second', '【設定変更】3 日前の 9:00 を過ぎると、2 段目');
select is(private.deadline_status(date '2026-12-10', timestamptz '2026-12-04 00:00:00+00'), 'past_first',
  '【設定変更】12/04 は、新しい日数（7 日前）では、1 段目');
update public.deadline_rules set days_before = case stage when 1 then 1 else 0 end, hour = 0;
select is(private.deadline_status(date '2026-12-10', timestamptz '2026-12-08 15:00:00+00'), 'normal', '【当日・0 時】1 日前の 0:00（JST）ちょうどは、まだ間に合う');
select is(private.deadline_status(date '2026-12-10', timestamptz '2026-12-08 15:00:00.001+00'), 'past_first', '【当日・0 時】1 日前の 0:00（JST）を過ぎると、1 段目');
select is(private.deadline_status(date '2026-12-10', timestamptz '2026-12-09 15:00:00+00'), 'past_first', '【当日・0 時】当日の 0:00（JST）ちょうどは、1 段目のまま');
select is(private.deadline_status(date '2026-12-10', timestamptz '2026-12-09 15:00:00.001+00'), 'past_second', '【当日・0 時】当日の 0:00（JST）を過ぎると、2 段目');
update public.deadline_rules set days_before = case stage when 1 then 5 else 2 end, hour = 15;

-- 設定の範囲と順序は、DB でも守られる
select throws_ok($$update public.deadline_rules set days_before = 15 where stage = 1$$, '23514', null, '1 段目の日数は、14 まで');
select throws_ok($$update public.deadline_rules set days_before = -1 where stage = 2$$, '23514', null, '2 段目の日数は、負にできない');
select throws_ok($$update public.deadline_rules set hour = 24$$, '23514', null, '時刻は、23 まで');
select throws_ok($$update public.deadline_rules set hour = -1$$, '23514', null, '時刻は、負にできない');
select throws_ok($$insert into public.deadline_rules (stage, days_before, hour) values (3, 1, 15)$$, '23514', null, '段は、1・2 だけ（3 段目は、作れない）');
select fk_ok('public', 'deadline_rules', 'settings_id', 'public', 'app_settings', 'id', '締切の設定は、app_settings を親にしている');
select throws_ok($$insert into public.deadline_rules (settings_id, stage, days_before, hour) values (false, 1, 5, 15)$$, '23503', null, '親の設定がない行（settings_id が false）は、作れない');
select throws_ok($$insert into public.deadline_rules (stage, days_before, hour) values (1, 5, 15)$$, '23505', null, '同じ段の行は、2 つ作れない');
-- 段をまたぐ順序は、コミットのときに見る（deferred）。このテストは、コミットしないので、その場で見る
set constraints public.deadline_rules_order_check immediate;
select throws_ok($$update public.deadline_rules set days_before = 5 where stage = 2$$, '23514', null, '2 段目は、1 段目（5）より小さくなければならない');
select throws_ok($$update public.deadline_rules set days_before = 2 where stage = 1$$, '23514', null, '1 段目は、2 段目（2）より大きくなければならない');
set constraints public.deadline_rules_order_check deferred;

-- 変えられるのは、システム管理者だけ（厨房・介護施設は、変えられない）
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.update_deadline_rules(6::smallint, 1::smallint, 12::smallint)$$, '【権限】システム管理者は、締切の設定を変更できる');
select is((select string_agg(days_before || '/' || hour, ',' order by stage) from public.deadline_rules), '6/12,1/12', '【権限】システム管理者の変更が、保存される（時刻は、全段に）');
set constraints public.deadline_rules_order_check immediate;
select throws_ok($$select public.update_deadline_rules(2::smallint, 5::smallint, 12::smallint)$$, '23514', null, '【順序】保存の関数も、2 段目が 1 段目以上の日数は、拒否する');
set constraints public.deadline_rules_order_check deferred;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.update_deadline_rules(5::smallint, 2::smallint, 10::smallint)$$, '42501', null, '【権限】厨房は、締切の設定を変更できない');
with u as (update public.deadline_rules set hour = 10 returning 1)
select is((select count(*) from u), 0::bigint, '【権限】厨房は、締切の表を、直接も変更できない（0 行）');
select lives_ok($$update public.app_settings set grams_per_go = 155$$, '【権限】厨房は、締切以外の設定（合の換算）は、これまでどおり変更できる');
select is((select count(*) from public.deadline_rules), 2::bigint, '【権限】厨房も、締切の設定は、読める');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.update_deadline_rules(5::smallint, 2::smallint, 10::smallint)$$, '42501', null, '【権限】介護施設は、締切の設定を変更できない');
with u as (update public.deadline_rules set hour = 10 returning 1)
select is((select count(*) from u), 0::bigint, '【権限】介護施設は、締切の表を、直接も変更できない（0 行）');
select throws_ok($$insert into public.deadline_rules (stage, days_before, hour) values (1, 1, 1)$$, '42501', null, '【権限】行の追加は、誰にもできない');
reset role;

select is((select array_agg(k::text order by k::text) from unnest(enum_range(null::public.request_kind)) k where private.requires_approval(k)),
  array['cancellation', 'diet_change', 'resume', 'snack_change', 'temporary_change'],
  '【方針】承認が要るのは、食事の形態の変更（基本食箋・期間限定）、食事停止（欠食・再開）、おやつの変更だけ');

-- ------------------------------------------------------------
-- 権限: 厨房は、依頼を送れない
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.submit_new_resident('厨房が登録', 'テスト', null, null, date '1940-04-01', null, null, date '2099-06-10', time '07:00',
  (select j from pj where k='basic'), (select j from aj where k='none'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, null)$$, '42501', null, '厨房は、利用者の登録（入所の依頼）を送れない');
select throws_ok($$select public.submit_request('cancellation', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  date '2099-06-10', 'asa', null, null, '{}'::jsonb, null)$$, '42501', null, '厨房は、依頼を送れない');
select throws_ok($$select public.withdraw_request(gen_random_uuid())$$, '42501', null, '厨房は、依頼を取り下げられない');
reset role;

-- ------------------------------------------------------------
-- 新しい利用者の登録 = 入所の依頼（介護施設）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;

select lives_ok($$select public.submit_new_resident('N', '新規', 'えぬ', null, date '1940-04-01', 1, 301, date '2099-06-10', time '12:00',
  (select j from pj where k='basic'), (select j from aj where k='present'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, 'よろしくお願いします')$$,
  '介護施設は、利用者の登録（入所の依頼）を送れる');
select is((select count(*) from public.residents where name = 'N 新規'), 1::bigint, '利用者（氏名・部屋）は、すぐに作られる');
select is((select floor::text || '/' || room::text from public.residents where name = 'N 新規'), '1/301', '階と部屋番号は、数値で保存される');
select is((select family_name || '/' || given_name || '/' || family_furigana || '/' || birth_date::text from public.residents where name = 'N 新規'),
  'N/新規/えぬ/1940-04-01', '姓・名・ふりがな・生年月日が、別々に保存される（氏名は、姓と名から作られる）');
select is((select allergy_status::text from public.residents where name = 'N 新規'), 'present', '【承認なし】入所と同時に、アレルギーが反映される');
select is((select count(*) from public.resident_allergens a join public.residents r on r.id = a.resident_id where r.name = 'N 新規'), 1::bigint, '入所と同時に、アレルゲンが付く');
select is((select count(*) from public.residency_periods p join public.residents r on r.id = p.resident_id where r.name = 'N 新規'), 1::bigint, '入所と同時に、入所期間が作られる');
select is((select count(*) from public.diet_profiles d join public.residents r on r.id = d.resident_id where r.name = 'N 新規' and d.request_id is not null), 1::bigint,
  '入所と同時に、基本食箋が作られ、どの依頼から来たか分かる');
select is((select count(*) from public.meal_plan('2099-06-10', '2099-06-14') where resident_id = (select id from public.residents where name = 'N 新規')), 14::bigint,
  '入所の食事（昼）から、すぐ食数に入る（初日 2 食 + 4 日 × 3 食）');
select is((select status::text || '/' || kind::text || '/' || auto_applied::text from public.requests where resident_id = (select id from public.residents where name = 'N 新規')), 'approved/admission/true',
  '入所の依頼は、承認済み（自動反映）として残る');
select is((select direction from public.resident_allergy_history where resident_id = (select id from public.residents where name = 'N 新規')), 'initial', '入所のときの、最初のアレルギーが、履歴に残る');
select is((select requested_by_staff_id from public.requests where resident_id = (select id from public.residents where name = 'N 新規')), '00000000-0000-0000-0000-0000000005a1'::uuid, '依頼元の職員が残る');
select is((select memo from public.requests where resident_id = (select id from public.residents where name = 'N 新規')), 'よろしくお願いします', '厨房への伝言が残る');
select is((select created_by from public.requests where resident_id = (select id from public.residents where name = 'N 新規')), '00000000-0000-0000-0000-000000000002'::uuid,
  '依頼した人（個人アカウント）が残る');
select is((select deadline_status from public.requests where resident_id = (select id from public.residents where name = 'N 新規')), 'normal', '遠い先の日付は、締切の警告なし');
-- 無効な職員・存在しない職員は、選べない
select throws_ok($$select public.submit_request('cancellation', (select id from public.residents where name = 'E 既存'), '00000000-0000-0000-0000-0000000005a2'::uuid, date '2099-07-12', 'asa', null, null, '{}'::jsonb, null)$$,
  '23503', null, '無効な（退職した）職員は、依頼元に選べない');
select throws_ok($$select public.submit_request('cancellation', (select id from public.residents where name = 'E 既存'), gen_random_uuid(), date '2099-07-12', 'asa', null, null, '{}'::jsonb, null)$$,
  '23503', null, '存在しない職員は、依頼元に選べない');


-- 入力の誤りは、依頼を送る時点で分かる（試しに反映して、取り消す）。何も作られない。
select set_config('test.requests_before', (select count(*) from public.requests)::text, true);
select throws_ok($$select public.submit_new_resident('エラー1', 'テスト', null, null, date '1940-04-01', null, null, date '2099-06-10', time '07:00',
  (select j from pj where k='no_cooking'), (select j from aj where k='none'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, null)$$, '23502', null, '炊き方がない食箋は、送れない');
select throws_ok($$select public.submit_new_resident('エラー2', 'テスト', null, null, date '1940-04-01', null, null, date '2099-06-10', time '07:00',
  (select j from pj where k='basic'), '{}'::jsonb,
  '00000000-0000-0000-0000-0000000005a1'::uuid, null)$$, '23502', null, '【安全】アレルギーの確認状況がないと、送れない');
select throws_ok($$select public.submit_new_resident('エラー3', 'テスト', null, null, date '1940-04-01', null, null, date '2099-06-10', time '07:00',
  (select j from pj where k='basic'), (select j from aj where k='present_empty'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, null)$$, '23514', null, '【安全】「あり」でアレルゲンがないと、送れない');
select throws_ok($$select public.submit_new_resident('エラー4', 'テスト', null, null, date '1940-04-01', null, null, date '2099-06-10', time '07:00',
  (select j from pj where k='basic'), (select j from aj where k='inactive'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, null)$$, '23503', null, '無効なアレルゲンは、送れない');
select throws_ok($$select public.submit_new_resident('   ', 'テスト', null, null, date '1940-04-01', null, null, date '2099-06-10', time '07:00',
  (select j from pj where k='basic'), (select j from aj where k='none'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, null)$$, '23514', null, '氏名が空だと、送れない');
select throws_ok($$select public.submit_new_resident('姓だけ', '', null, null, date '1940-04-01', null, null, date '2099-06-10', time '07:00',
  (select j from pj where k='basic'), (select j from aj where k='none'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, null)$$, '23514', null, '名が空だと、送れない（姓・名は、どちらも必須）');
select throws_ok($$select public.submit_new_resident('生年月日なし', 'テスト', null, null, null, null, null, date '2099-06-10', time '07:00',
  (select j from pj where k='basic'), (select j from aj where k='none'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, null)$$, '23514', null, '生年月日がないと、送れない');
select throws_ok($$select public.submit_new_resident('未来', 'テスト', null, null, date '2999-06-10', null, null, date '2099-06-10', time '07:00',
  (select j from pj where k='basic'), (select j from aj where k='none'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, null)$$, '23514', null, '未来の生年月日は、送れない');
select throws_ok($$select public.submit_new_resident('古い', 'テスト', null, null, date '1800-06-10', null, null, date '2099-06-10', time '07:00',
  (select j from pj where k='basic'), (select j from aj where k='none'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, null)$$, '23514', null, '1900 年より前の生年月日は、送れない');
select is((select count(*) from public.residents where name like 'エラー%'), 0::bigint, '失敗した依頼では、利用者も作られない（ロールバック）');
select is((select count(*) from public.requests), current_setting('test.requests_before')::bigint, '失敗した依頼は、残らない');


-- 依頼の直接の書き込みは、誰にもできない
select throws_ok($$update public.requests set status = 'approved'$$, '42501', null, '【承認の担保】介護施設は、依頼を「承認済み」に、書き換えられない');
select throws_ok($$insert into public.requests (resident_id, kind) select id, 'cancellation' from public.residents limit 1$$, '42501', null, '依頼を、テーブルに直接追加できない');
select throws_ok($$delete from public.requests$$, '42501', null, '依頼を、削除できない');
reset role;

-- ------------------------------------------------------------
-- 承認（厨房）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;

select throws_ok($$update public.requests set status = 'approved'$$, '42501', null, '【承認の担保】厨房も、依頼を直接書き換えられない（承認の関数だけ）');
select throws_ok($$select public.approve_request((select id from public.requests where kind = 'admission'))$$, '23514', null,
  '承認なしで反映済みの依頼は、承認待ちではないので、承認できない');
select throws_ok($$select public.approve_request(gen_random_uuid())$$, 'P0002', null, '存在しない依頼は、承認できない');
reset role;

-- ------------------------------------------------------------
-- 基本食箋の変更（人のデータの変更 = 自動で、依頼になる）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;

select lives_ok($$select public.submit_request('diet_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(5), 'hiru', null, null, jsonb_build_object('profile', (select j from pj where k = 'porridge')), '嚥下が弱くなった')$$,
  '基本食箋の変更を、依頼として送れる');
select is((select count(*) from public.diet_profiles d join public.residents r on r.id = d.resident_id where r.name = 'E 既存'), 1::bigint,
  '【承認の担保】承認されるまで、基本食箋は、変わらない');
select is((select staple_cooking_type_id from public.meal_plan(pg_temp.jd(5), pg_temp.jd(5))
           where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'hiru'),
  (select id from public.cooking_types where name = '軟飯'), '承認されるまで、食箋の計算も、元のまま');
select throws_ok($$select public.approve_request((select id from public.requests where kind = 'diet_change' and status = 'pending'))$$,
  '42501', null, '【承認の担保】介護施設は、承認できない');
select throws_ok($$select public.reject_request((select id from public.requests where kind = 'diet_change' and status = 'pending'), 'x')$$,
  '42501', null, '介護施設は、否認できない');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.requests where status = 'pending'), 1::bigint, '厨房は、承認待ちの依頼が見える');
select lives_ok($$select public.approve_request((select id from public.requests where kind = 'diet_change' and status = 'pending'))$$, '厨房が、基本食箋の変更を承認する');
select is((select count(*) from public.diet_profiles d join public.residents r on r.id = d.resident_id where r.name = 'E 既存'), 2::bigint, '承認で、新しい版が足される（過去の版は、残る）');
select is((select staple_cooking_type_id from public.meal_plan(pg_temp.jd(5), pg_temp.jd(5))
           where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'hiru'),
  (select id from public.cooking_types where name = '粥'), '承認後、指定した食事から、新しい食箋が計算に使われる');
select is((select staple_cooking_type_id from public.meal_plan(pg_temp.jd(5), pg_temp.jd(5))
           where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'asa'),
  (select id from public.cooking_types where name = '軟飯'), '指定した食事より前（朝）は、元のまま');
reset role;

-- ------------------------------------------------------------
-- 基本食箋の変更: 承認の前に、同じ日時の版ができていたら、承認のときに、失敗する（反映されない）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.submit_request('diet_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(15), 'asa', null, null, jsonb_build_object('profile', (select j from pj where k = 'basic')), null)$$, '依頼 A（ある日の朝から）');
select lives_ok($$select public.submit_request('diet_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(15), 'asa', null, null, jsonb_build_object('profile', (select j from pj where k = 'porridge')), null)$$, '依頼 B（同じ日の朝から。承認前は、まだ衝突しない）');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.approve_request((select id from public.requests where kind = 'diet_change' and status = 'pending' order by created_at, id limit 1))$$, '依頼 A を承認');
select throws_ok($$select public.approve_request((select id from public.requests where kind = 'diet_change' and status = 'pending' limit 1))$$, '23505', null,
  '依頼 B は、同じ開始日時の版が、すでにあるため、承認に失敗する');
select is((select status::text from public.requests where kind = 'diet_change' and start_date = pg_temp.jd(15) order by created_at desc, id desc limit 1), 'pending',
  '承認に失敗した依頼は、承認待ちのまま（何も反映されない）');
select lives_ok($$select public.reject_request((select id from public.requests where kind = 'diet_change' and status = 'pending' limit 1), '同じ日時の依頼が、すでに承認されているため')$$, '厨房は、依頼を否認できる');
select is((select review_note from public.requests where status = 'rejected'), '同じ日時の依頼が、すでに承認されているため', '否認の理由が残る');
select is((select count(*) from public.diet_profiles d join public.residents r on r.id = d.resident_id where r.name = 'E 既存'), 3::bigint, '否認では、何も反映されない');
select throws_ok($$select public.reject_request((select id from public.requests where status = 'rejected' limit 1), 'x')$$, 'P0002', null, '処理済みの依頼は、否認できない');
reset role;

-- ------------------------------------------------------------
-- アレルギーの変更（承認なし。すぐ反映して、履歴を残す）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.submit_request('allergy_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  null, null, null, null, jsonb_build_object('allergy', (select j from aj where k = 'present')), null)$$, 'アレルギーの変更は、承認なしで、送れる');
select is((select allergy_status::text from public.residents where name = 'E 既存'), 'present', '【承認なし】アレルギーは、すぐ反映される');
select is((select count(*) from public.resident_allergens a join public.residents r on r.id = a.resident_id where r.name = 'E 既存'), 1::bigint, 'アレルゲンが、すぐ付く');
select throws_ok($$select public.submit_request('allergy_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  null, null, null, null, jsonb_build_object('allergy', (select j from aj where k = 'present_empty')), null)$$, '23514', null, '【安全】「あり」でアレルゲンがない変更は、送れない');
select throws_ok($$select public.submit_request('allergy_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  null, null, null, null, jsonb_build_object('allergy', (select j from aj where k = 'inactive')), null)$$, '23503', null, '無効なアレルゲンへの変更は、送れない');
select is((select deadline_status from public.requests where kind = 'allergy_change'), 'normal', 'アレルギーの変更は、締切の警告がない');
select is((select status::text || '/' || auto_applied::text from public.requests where kind = 'allergy_change'), 'approved/true', '依頼は、承認済み（自動反映）として残る');
select is((select direction from public.resident_allergy_history where resident_id = (select id from public.residents where name = 'E 既存')), 'added', '履歴: 追加（向きが残る）');
select is((select (before ->> 'status') || '→' || (after ->> 'status') from public.resident_allergy_history where resident_id = (select id from public.residents where name = 'E 既存')), 'none→present', '履歴: 変更の前→後が残る');
select is((select changed_by from public.resident_allergy_history where resident_id = (select id from public.residents where name = 'E 既存')), '00000000-0000-0000-0000-000000000002'::uuid, '履歴: 誰が変更したか（個人アカウント）が残る');
select is((select requested_by_staff_id from public.resident_allergy_history where resident_id = (select id from public.residents where name = 'E 既存')), '00000000-0000-0000-0000-0000000005a1'::uuid, '履歴: 誰からの依頼か（職員）が残る');
select lives_ok($$select public.submit_request('allergy_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  null, null, null, null, jsonb_build_object('allergy', (select j from aj where k = 'none')), null)$$, '「なし」への変更も、承認なしで、送れる');
select is((select count(*) from public.resident_allergens a join public.residents r on r.id = a.resident_id where r.name = 'E 既存'), 0::bigint, '「なし」への変更で、アレルゲンが、すべて外れる');
select is((select allergy_note from public.residents where name = 'E 既存'), null::text, '補足も消える');
select is((select direction from public.resident_allergy_history where resident_id = (select id from public.residents where name = 'E 既存') order by changed_at desc limit 1), 'removed', '【安全】履歴: 消した変更は、removed として残る');
select is((select count(*) from public.resident_allergy_history where resident_id = (select id from public.residents where name = 'E 既存')), 2::bigint, '変更の履歴が、変更の数だけ残る');
select throws_ok($$update public.resident_allergy_history set direction = 'added'$$, '42501', null, '履歴を、書き換えられない');
select throws_ok($$delete from public.resident_allergy_history$$, '42501', null, '履歴を、消せない');
reset role;

-- ------------------------------------------------------------
-- 期間限定の変更
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.submit_request('temporary_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(0), 'asa', pg_temp.jd(1), 'yoru', (select j from oj where k = 'side_kizami'), '風邪のため')$$, '期間限定の変更を、依頼として送れる');
select is((select count(*) from public.meal_exceptions), 0::bigint, '【承認の担保】承認されるまで、期間限定の変更は、作られない');
select throws_ok($$select public.submit_request('temporary_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(0), 'asa', null, null, (select j from oj where k = 'side_kizami'), null)$$, '23502', null, '期間限定の変更は、終了が必須');
select throws_ok($$select public.submit_request('temporary_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(0), 'asa', pg_temp.jd(1), 'yoru', (select j from oj where k = 'rice_without_portion'), null)$$, '23514', null, '米を使う炊き方への変更は、量が必須');
select throws_ok($$select public.submit_request('temporary_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(0), 'asa', pg_temp.jd(1), 'yoru', (select j from oj where k = 'empty'), null)$$, '23514', null, '食箋（profile）のない期間限定の変更は、送れない');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.approve_request((select id from public.requests where kind = 'temporary_change' and status = 'pending'))$$, '承認する');
select is((select side_form_id from public.meal_plan(pg_temp.jd(0), pg_temp.jd(0)) where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'hiru'),
  (select id from public.side_forms where name = 'きざみ'), '承認後、期間中は、副食がきざみで計算される');
select is((select side_form_id from public.meal_plan(pg_temp.jd(2), pg_temp.jd(2)) where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'asa'),
  (select id from public.side_forms where name = '普通'), '期間が終わると、元に戻る');
reset role;

-- ------------------------------------------------------------
-- 期間限定の変更（曜日・食札の特記事項を持つ食箋）
-- ------------------------------------------------------------
insert into oj (k, j) values ('temp_profile', jsonb_build_object('profile', jsonb_build_object(
  'staple_cooking_type_id', (select id from public.cooking_types where name = '粥'),
  'staple_portion_size_id', (select id from public.portion_sizes where name = '少なめ'),
  'side_form_id', (select id from public.side_forms where name = 'きざみ'),
  'soup_form_id', (select id from public.soup_forms where name = '具あり'),
  'card_note', '期間限定の特記',
  'skips', jsonb_build_array(jsonb_build_object('meal', 'hiru', 'weekdays', jsonb_build_array(1, 2, 3, 4, 5, 6, 7))))));
insert into oj (k, j) values ('temp_profile_bad', jsonb_build_object('profile', jsonb_build_object(
  'staple_cooking_type_id', (select id from public.cooking_types where name = '粥'),
  'side_form_id', (select id from public.side_forms where name = 'きざみ'))));
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.submit_request('temporary_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(10), 'asa', pg_temp.jd(11), 'yoru', (select j from oj where k = 'temp_profile'), '期間限定の食箋')$$, '期間中の食箋（曜日つき）を、依頼として送れる');
select throws_ok($$select public.submit_request('temporary_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(10), 'asa', pg_temp.jd(11), 'yoru', (select j from oj where k = 'temp_profile_bad'), null)$$, '23502', null, '期間中の食箋も、基本食箋と同じ検査（汁物が必須）');
reset role;
select is((select count(*) from public.diet_profiles where exception_id is not null), 1::bigint, '【承認の担保】承認されるまで、期間限定の食箋は、増えない（前の 1 件だけ）');
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.approve_request((select id from public.requests where kind = 'temporary_change' and status = 'pending'))$$, '承認する');
select is((select count(*) from public.diet_profiles where exception_id is not null), 2::bigint, '承認後、期間に紐づく食箋が、1 つ増える');
select is((select cooking_type_name from (
  select ct.name as cooking_type_name from public.meal_plan(pg_temp.jd(10), pg_temp.jd(10)) p
  join public.cooking_types ct on ct.id = p.staple_cooking_type_id
  where p.resident_id = (select id from public.residents where name = 'E 既存') and p.meal = 'asa') x), '粥', '期間中は、期間限定の食箋の主食で計算される');
select is((select side_form_id from public.meal_plan(pg_temp.jd(10), pg_temp.jd(10)) where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'yoru'),
  (select id from public.side_forms where name = 'きざみ'), '期間中は、副食も、期間限定の食箋');
select is((select cancelled from public.meal_plan(pg_temp.jd(10), pg_temp.jd(10)) where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'hiru'), true,
  '期間限定の食箋の「提供しない曜日」が、効く（昼は、提供しない）');
select is((select cancelled from public.meal_plan(pg_temp.jd(10), pg_temp.jd(10)) where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'asa'), false,
  '提供する食事は、欠食にならない');
select is((select d.card_note from public.meal_plan(pg_temp.jd(11), pg_temp.jd(11)) p join public.diet_profiles d on d.id = p.diet_profile_id
  where p.resident_id = (select id from public.residents where name = 'E 既存') and p.meal = 'asa'), '期間限定の特記', '食札の特記事項は、期間限定の食箋のもの');
select is((select cancelled from public.meal_plan(pg_temp.jd(12), pg_temp.jd(12)) where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'hiru'), false,
  '期間が終わると、昼の欠食も、なくなる');
select is((select d.exception_id from public.meal_plan(pg_temp.jd(12), pg_temp.jd(12)) p join public.diet_profiles d on d.id = p.diet_profile_id
  where p.resident_id = (select id from public.residents where name = 'E 既存') and p.meal = 'asa'), null::uuid, '期間が終わると、基本食箋に戻る');
reset role;

-- 【仕様】期間限定の食箋は、基本食箋の「提供しない曜日」を引き継がない（期間中は、期間限定の食箋の曜日だけが使われる）。
--   画面は、基本食箋と曜日が違うときに、注意を出す（src/lib/diet/skips.ts の diffSkippedDays）。
--   ここでは、基本食箋に「夕は毎日、提供しない」を足し（確認が終われば消す）、期間の内と外で比べる。
create temp table base_skip_probe as
  select p.diet_profile_id from public.meal_plan(pg_temp.jd(12), pg_temp.jd(12)) p
  where p.resident_id = (select id from public.residents where name = 'E 既存') and p.meal = 'yoru';
insert into public.diet_profile_skips (diet_profile_id, meal, weekday_mask)
  select diet_profile_id, 'yoru', 127 from base_skip_probe;
select is((select cancelled from public.meal_plan(pg_temp.jd(10), pg_temp.jd(10)) where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'yoru'), false,
  '【仕様】期間限定の食箋に、夕の「提供しない」が無ければ、基本食箋で夕を提供しなくても、期間中は欠食にならない');
select is((select cancelled from public.meal_plan(pg_temp.jd(12), pg_temp.jd(12)) where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'yoru'), true,
  '期間が終わると、基本食箋の「提供しない」が、また効く');
delete from public.diet_profile_skips
  where diet_profile_id = (select diet_profile_id from base_skip_probe) and meal = 'yoru';
drop table base_skip_probe;

-- ------------------------------------------------------------
-- 欠食と再開（欠食の終了）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.submit_request('cancellation', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(58), 'hiru', null, null, '{}'::jsonb, '入院')$$, '終了未定の欠食を、依頼として送れる');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.approve_request((select id from public.requests where kind = 'cancellation' and status = 'pending'))$$, '承認する');
select is((select cancelled from public.meal_plan(pg_temp.jd(100), pg_temp.jd(100)) where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'asa'), true,
  '承認後、終了未定の欠食は、ずっと続く');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.submit_request('resume', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  null, null, pg_temp.jd(67), 'yoru', jsonb_build_object('exception_id', (select id from public.meal_exceptions where kind = 'cancellation' and end_date is null)), '退院')$$,
  '欠食の終了（再開）を、依頼として送れる');
select is((select count(*) from public.meal_exceptions where kind = 'cancellation' and end_date is null), 1::bigint, '【承認の担保】承認されるまで、欠食は、終了しない');
select throws_ok($$select public.submit_request('resume', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  null, null, pg_temp.jd(27), 'yoru', jsonb_build_object('exception_id', (select id from public.meal_exceptions where kind = 'cancellation' and end_date is null)), null)$$, '23514', null,
  '欠食の終了が、開始より前だと、送れない');
select throws_ok($$select public.submit_request('resume', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  null, null, pg_temp.jd(67), 'yoru', jsonb_build_object('exception_id', gen_random_uuid()), null)$$, '23514', null, '存在しない欠食の終了は、送れない');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.approve_request((select id from public.requests where kind = 'resume' and status = 'pending'))$$, '承認する');
select is((select cancelled from public.meal_plan(pg_temp.jd(67), pg_temp.jd(67)) where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'yoru'), true, '終了の食事（夕）までは、欠食');
select is((select cancelled from public.meal_plan(pg_temp.jd(68), pg_temp.jd(68)) where resident_id = (select id from public.residents where name = 'E 既存') and meal = 'asa'), false, '終了の次の食事から、提供する');
reset role;

-- ------------------------------------------------------------
-- 退所（承認なし。すぐ止まる）と、再入所（承認なし）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.submit_request('admission', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(178), 'asa', null, null, jsonb_build_object('time', '07:00', 'profile', (select j from pj where k = 'basic'), 'allergy', (select j from aj where k = 'none')), null)$$, '23514', null,
  '入所中の利用者に、入所は、送れない（退所が先）');
-- 退所の前に、承認待ちの依頼を 2 つ作っておく（最後の食事の、前から始まるものと、後から始まるもの）
select lives_ok($$select public.submit_request('diet_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(95), 'asa', null, null, jsonb_build_object('profile', (select j from pj where k = 'porridge')), '最後の食事より前')$$, '最後の食事より前から始まる変更依頼');
select lives_ok($$select public.submit_request('diet_change', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(131), 'asa', null, null, jsonb_build_object('profile', (select j from pj where k = 'porridge')), '最後の食事より後')$$, '最後の食事より後から始まる変更依頼');
select lives_ok($$select public.submit_request('discharge', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  null, null, pg_temp.jd(116), 'yoru', jsonb_build_object('time', '23:00'), '施設を移る')$$, '退所は、承認なしで、送れる');
select is((select count(*) from public.residency_periods p join public.residents r on r.id = p.resident_id where r.name = 'E 既存' and p.end_date is null), 0::bigint,
  '【承認なし】退所は、すぐ反映される（入所中でなくなる）');
select is((select status::text || '/' || auto_applied::text from public.requests where kind = 'discharge'), 'approved/true', '退所の依頼は、承認済み（自動反映）として残る');
select is((select reviewed_by from public.requests where kind = 'discharge'), null::uuid, '承認した人は、いない（自動反映）');
select is((select created_by from public.requests where kind = 'discharge'), '00000000-0000-0000-0000-000000000002'::uuid, '依頼した人（個人アカウント）は、残る');
select is((select requested_by_staff_id from public.requests where kind = 'discharge'), '00000000-0000-0000-0000-0000000005a1'::uuid, '依頼元の職員も、残る');
select is((select count(*) from public.meal_plan(pg_temp.jd(116), pg_temp.jd(116)) where resident_id = (select id from public.residents where name = 'E 既存')), 3::bigint, '退所の日の夕までは、対象');
select is((select count(*) from public.meal_plan(pg_temp.jd(117), pg_temp.jd(117)) where resident_id = (select id from public.residents where name = 'E 既存')), 0::bigint, '退所の翌日から、対象外');
select is((select status::text from public.requests where kind = 'diet_change' and start_date = pg_temp.jd(131)), 'withdrawn',
  '最後の食事より後ろの、承認待ちの依頼は、自動で取り下げられる');
select is((select withdrawn_reason from public.requests where kind = 'diet_change' and start_date = pg_temp.jd(131)), '退所のため、自動で取り下げました', '取り下げの理由が残る');
select is((select status::text from public.requests where kind = 'diet_change' and start_date = pg_temp.jd(95)), 'pending',
  '最後の食事より前から始まる依頼は、取り下げられない');
select throws_ok($$select public.submit_request('discharge', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  null, null, pg_temp.jd(147), 'yoru', jsonb_build_object('time', '23:00'), null)$$, '23514', null, '入所中でない利用者の退所は、送れない');
select throws_ok($$select public.submit_request('discharge', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  null, null, pg_temp.jd(116), 'yoru', jsonb_build_object('time', '23:00'), null)$$, '23514', null, '同じ退所を、もう一度は、送れない');
select lives_ok($$select public.submit_request('admission', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(178), 'asa', null, null, jsonb_build_object('time', '07:00', 'profile', (select j from pj where k = 'basic'), 'allergy', (select j from aj where k = 'present')), null)$$,
  '退所した利用者の再入所は、承認なしで、送れる');
select is((select count(*) from public.residency_periods p join public.residents r on r.id = p.resident_id
           where r.name = 'E 既存' and p.start_date = pg_temp.jd(178) and p.end_date is null), 1::bigint, '【承認なし】再入所は、すぐ反映される');
select is((select count(*) from public.meal_plan(pg_temp.jd(178), pg_temp.jd(178)) where resident_id = (select id from public.residents where name = 'E 既存')), 3::bigint, '再入所の日から、食数に入る');
select throws_ok($$select public.submit_request('admission', (select id from public.residents where name = 'E 既存'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(100), 'asa', null, null, jsonb_build_object('time', '07:00', 'profile', (select j from pj where k = 'basic'), 'allergy', (select j from aj where k = 'none')), null)$$, '23514', null,
  '入所中の利用者に、重ねて入所は、送れない');
reset role;

-- ------------------------------------------------------------
-- 取り下げ（承認待ちの依頼だけ）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.withdraw_request((select id from public.requests where kind = 'diet_change' and start_date = pg_temp.jd(95) and status = 'pending'))$$,
  '介護施設は、承認前の依頼を、取り下げられる');
select is((select status::text from public.requests where kind = 'diet_change' and start_date = pg_temp.jd(95)), 'withdrawn', '取り下げた依頼は、取り下げ済みになる');
select throws_ok($$select public.withdraw_request((select id from public.requests where status = 'withdrawn' limit 1))$$, 'P0002', null, '処理済みの依頼は、取り下げられない');
select throws_ok($$select public.withdraw_request((select id from public.requests where kind = 'discharge'))$$, 'P0002', null, '承認なしで反映済みの依頼は、取り下げられない');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.approve_request((select id from public.requests where status = 'withdrawn' limit 1))$$, '23514', null, '取り下げた依頼は、承認できない');
reset role;

-- ------------------------------------------------------------
-- 締切の警告は、警告のみ（依頼は、作られる）
-- ------------------------------------------------------------
-- 今日が入所期間に入っている利用者（食事の変更は、入所期間の中だけ受け付ける）
select private.admit_resident('D 締切', null, null, null, pg_temp.jd(-30), 'asa',
  (select j from pj where k = 'basic'), (select j from aj where k = 'none'));
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.submit_request('cancellation', (select id from public.residents where name = 'D 締切'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(0), 'asa', pg_temp.jd(1), 'yoru', '{}'::jsonb, null)$$, '締切を過ぎた当日の依頼は、送れる（警告のみ）');
select is((select deadline_status from public.requests where kind = 'cancellation' and start_date = pg_temp.jd(0)), 'past_second', '締切の警告が、依頼に記録される');

-- 対象日が今日より前の依頼は、受け付けない（食事の変更・欠食・再開）。入所・退所は、後から登録できるので、対象外
select throws_ok($$select public.submit_request('cancellation', (select id from public.residents where name = 'D 締切'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  date '2020-06-10', 'asa', date '2020-06-11', 'yoru', '{}'::jsonb, null)$$, 'P0001', '対象の日が、過去の日付になっています', '【過去日】欠食は、過去の日付だと、受け付けない');
select throws_ok($$select public.submit_request('diet_change', (select id from public.residents where name = 'D 締切'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(-1), 'asa', null, null, jsonb_build_object('profile', (select j from pj where k = 'porridge')), null)$$, 'P0001', '対象の日が、過去の日付になっています', '【過去日】昨日からの基本食箋の変更は、受け付けない');
select is((select count(*) from public.requests where kind = 'cancellation' and start_date = date '2020-06-10'), 0::bigint, '【過去日】拒否した依頼は、作られない');
reset role;

-- 設定を変えると、依頼に記録される判定も、新しい値になる（now() が基準なので、対象日は、今日から 10 日後）
--   既定（5・2・15）なら、10 日先は、まだ間に合う。14 日前・12 日前・0 時の設定なら、2 段目を過ぎている
update public.deadline_rules set days_before = case stage when 1 then 14 else 12 end, hour = 0;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.submit_request('cancellation', (select id from public.residents where name = 'D 締切'),
  '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(10), 'asa', pg_temp.jd(10), 'asa', '{}'::jsonb, null)$$,
  '【設定変更】設定を変えた施設の依頼が、作られる');
select is((select deadline_status from public.requests where kind = 'cancellation' and start_date = pg_temp.jd(10)),
  'past_second', '【設定変更】依頼に記録される締切の判定が、新しい設定（14・12 日前）で決まる');
reset role;
update public.deadline_rules set days_before = case stage when 1 then 5 else 2 end, hour = 15;
select is((select deadline_status from public.requests where kind = 'cancellation' and start_date = pg_temp.jd(10)),
  'past_second', '【再計算しない】設定を戻しても、過去の依頼に記録された判定は、そのまま');
select is(private.deadline_status(pg_temp.jd(10), now()), 'normal',
  '（確認）既定の設定に戻すと、10 日先の対象日は、まだ間に合う');

-- ------------------------------------------------------------
-- 通知（厨房・システム管理者だけが見る）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.notifications where kind = 'admitted'), 2::bigint, '入所（新規・再入所）の通知が、作られる');
select is((select count(*) from public.notifications where kind = 'admitted' and (payload ->> 'is_new')::boolean), 1::bigint, '新規の入所と、再入所が、区別できる');
select is((select count(*) from public.notifications where kind = 'request_received' and payload ->> 'request_kind' = 'resume'), 1::bigint,
  '承認が要る依頼（欠食の終了）が届いた通知が、作られる');
select is((select count(*) from public.notifications where kind = 'request_received' and payload ->> 'request_kind' = 'diet_change'), 5::bigint,
  '承認が要る依頼（基本食箋の変更）が届いた通知が、依頼の数だけ作られる');
select is((select count(*) from public.notifications where kind = 'discharged'), 1::bigint, '退所の通知が、作られる');
select is((select (payload ->> 'withdrawn_count')::int from public.notifications where kind = 'discharged'), 1, '退所の通知に、自動で取り下げた依頼の数が入る');
select is((select count(*) from public.notifications where kind = 'allergy_changed'), 2::bigint, 'アレルギーの変更の通知が、変更の数だけ作られる');
select is((select count(*) from public.notifications where kind = 'allergy_changed' and payload ->> 'direction' = 'removed'), 1::bigint,
  '【安全】アレルゲンを消す・「なし」にする変更は、向き（removed）が通知に残る');
select is((select count(*) from public.notifications where kind = 'allergy_changed' and payload ->> 'direction' = 'added'), 1::bigint, '追加は、向き（added）が通知に残る');
select is((select count(*) from public.notifications n where n.request_id is null), 0::bigint, 'どの通知も、元の依頼に、たどれる');

select is(public.unread_notification_count(), (select count(*)::integer from public.notifications), '最初は、すべて未読');
select is(public.mark_notifications_read(array[(select id from public.notifications where kind = 'discharged')]), 1, '1 件を既読にする');
select is(public.unread_notification_count(), (select count(*)::integer from public.notifications) - 1, '未読が 1 件減る');
select is(public.mark_notifications_read(array[(select id from public.notifications where kind = 'discharged')]), 0, '同じ通知を、もう一度既読にしても、増えない');
select is(public.mark_notifications_read(), (select count(*)::integer from public.notifications) - 1, '省略すると、残りがすべて既読になる');
select is(public.unread_notification_count(), 0, '未読が 0 になる');

select throws_ok($$insert into public.notifications (kind, resident_id) select 'discharged', id from public.residents limit 1$$, '42501', null, '通知を、直接作れない');
select throws_ok($$update public.notifications set kind = 'admitted'$$, '42501', null, '通知を、直接書き換えられない');
select throws_ok($$delete from public.notifications$$, '42501', null, '通知を、直接消せない');
select throws_ok($$insert into public.notification_reads (notification_id) select id from public.notifications limit 1$$, '42501', null, '既読を、直接付けられない');
reset role;

-- 介護施設には、通知は見えない（厨房に向けた通知）
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.notifications), 0::bigint, '介護施設は、通知が見えない');
select is(public.unread_notification_count(), 0, '介護施設の未読は、0');
select throws_ok($$select public.mark_notifications_read()$$, '42501', null, '介護施設は、既読にする操作ができない');
reset role;

-- ------------------------------------------------------------
-- 無効なユーザーは、何も見えず、何もできない
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000006', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.requests), 0::bigint, '無効なユーザーには、依頼が見えない');
select throws_ok($$select public.approve_request((select id from public.requests limit 1))$$, '42501', null, '無効なユーザーは、依頼を承認できない');
select throws_ok($$select public.submit_request('cancellation', (select id from public.residents limit 1),
  '00000000-0000-0000-0000-0000000005a1'::uuid, date '2099-06-10', 'asa', null, null, '{}'::jsonb, null)$$,
  '42501', null, '無効なユーザーは、依頼を送れない');
reset role;

set local role anon;
select throws_ok($$select public.submit_request('cancellation', gen_random_uuid(),
  '00000000-0000-0000-0000-0000000005a1'::uuid, date '2099-06-10', 'asa', null, null, '{}'::jsonb, null)$$, '42501', null, '匿名は、依頼を送れない');
reset role;

-- 「入所者数に数えない」の印（検食など）
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select is_tasting from public.residents where name = 'N 新規'), false, '「入所者数に数えない」の印は、指定しなければ、付かない');
select lives_ok($$select public.submit_new_resident('T', '検食', null, null, date '1940-04-01', null, null, date '2099-06-10', time '12:00',
  (select j from pj where k='basic'), (select j from aj where k='present'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, null, true)$$,
  '利用者の登録で、「入所者数に数えない」の印を付けられる');
select is((select is_tasting from public.residents where name = 'T 検食'), true, '印が、保存される');
select lives_ok($$update public.residents set is_tasting = false where name = 'T 検食'$$, '介護施設は、登録後も、印を外せる');
select is((select is_tasting from public.residents where name = 'T 検食'), false, '印が、外れている');
reset role;

-- ------------------------------------------------------------
-- 依頼元の職員は、任意（依頼元は、依頼を送ったアカウント）
--   アプリは引数を名前で渡し、p_requested_by を省略する。null を渡しても、同じ
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.submit_new_resident(
  p_family_name => 'Z', p_given_name => '職員なし', p_family_furigana => null, p_given_furigana => null,
  p_birth_date => date '1940-04-01', p_floor => null, p_room => null,
  p_start_date => pg_temp.jd(-10), p_start_time => time '07:00',
  p_profile => (select j from pj where k = 'basic'), p_allergy => (select j from aj where k = 'none'))$$,
  '依頼元の職員を省略して、利用者を登録（入所）できる');
select is((select count(*) from public.requests where resident_id = (select id from public.residents where name = 'Z 職員なし')
             and kind = 'admission' and requested_by_staff_id is null and created_by = '00000000-0000-0000-0000-000000000002'), 1::bigint,
  '入所: 依頼元の職員は空で、送ったアカウントが残る');
select lives_ok($$select public.submit_request(
  p_kind => 'allergy_change', p_resident_id => (select id from public.residents where name = 'Z 職員なし'),
  p_payload => jsonb_build_object('allergy', (select j from aj where k = 'present')))$$,
  '依頼元の職員を省略して、アレルギーの変更を送れる');
select is((select count(*) from public.resident_allergy_history where resident_id = (select id from public.residents where name = 'Z 職員なし')
             and requested_by_staff_id is null), 2::bigint,
  'アレルギーの履歴（入所・変更）も、依頼元の職員は空');
select lives_ok($$select public.submit_request('cancellation', (select id from public.residents where name = 'Z 職員なし'),
  null, pg_temp.jd(20), 'asa', pg_temp.jd(20), 'asa')$$,
  '依頼元の職員に null を渡して、承認が要る依頼を送れる');
select lives_ok($$select public.submit_request(
  p_kind => 'discharge', p_resident_id => (select id from public.residents where name = 'Z 職員なし'),
  p_end_date => pg_temp.jd(0), p_payload => jsonb_build_object('time', '18:00'))$$,
  '依頼元の職員を省略して、退所できる');
select is((select cancellation_fee_status::text from public.requests
            where resident_id = (select id from public.residents where name = 'Z 職員なし') and kind = 'discharge'), 'checking',
  '急な退所のキャンセル料の自動フラグは、依頼元の職員がなくても付く');
reset role;

select * from finish();
rollback;
