-- DB セキュリティ強化のテスト
-- 実行: supabase test db
begin;
select no_plan();
-- 検食の行（migration が作る）は、この試験の数に入れない（検食は tasting_resident.test.sql で確かめる）
delete from public.residents where is_tasting;

-- jd(n) = 今日（JST）の n 日後。DB の「過去日の拒否」と同じ基準（now() は、トランザクション中は固定）。
-- 依頼の対象日は、今日より前だと受け付けられないので、固定の日付ではなく、これで作る。
create function pg_temp.jd(n int) returns date language sql stable
as $$ select (now() at time zone 'Asia/Tokyo')::date + n $$;

-- 監査ログを空にする（テストの最後にロールバックされる）。
delete from public.audit_logs;

-- ------------------------------------------------------------
-- 準備
-- ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner1@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'soup1@example.test'),
  ('00000000-0000-0000-0000-000000000003', 'hub1@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'inactive1@example.test');

insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-000000000001', 'オーナー', 'owner',     true),
  ('00000000-0000-0000-0000-000000000002', '介護施設', 'facility',  true),
  ('00000000-0000-0000-0000-000000000003', '厨房',     'kitchen',   true),
  ('00000000-0000-0000-0000-000000000004', '退職者',   'kitchen',   false);

insert into public.staff (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000005a1', '職員 A', true);

create temp table m as
select
  (select id from public.cooking_types where name = '普通')     as ct_normal,
  (select id from public.cooking_types where name = '軟飯')     as ct_soft,
  (select id from public.cooking_types where name = '粥')       as ct_porridge,
  (select id from public.portion_sizes where name = '普通')     as ps_normal,
  (select id from public.portion_sizes where name = '大盛り')   as ps_large,
  (select id from public.side_forms    where name = '普通')     as sf_normal,
  (select id from public.side_forms    where name = 'きざみ')   as sf_kizami,
  (select id from public.side_forms    where name = 'ミキサー') as sf_mixer,
  (select id from public.soup_forms    where name = '具あり')   as sp_gu,
  (select id from public.soup_forms    where name = '具無し')   as sp_none,
  (select id from public.allergens     where name = '卵')       as al_egg,
  (select id from public.allergens     where name = '乳')       as al_milk;
grant select on m to authenticated;

-- テスト利用者
select private.admit_resident(
  '安全 太郎', 'あんぜん たろう', 1, 101,
  date '2026-12-01', 'asa',
  (select jsonb_build_object(
    'staple_cooking_type_id', ct_normal,
    'staple_portion_size_id', ps_normal,
    'side_form_id', sf_normal,
    'soup_form_id', sp_gu
  ) from m),
  '{"status":"none"}'::jsonb
);

create temp table r as select id, name from public.residents;
grant select on r to authenticated;

-- ------------------------------------------------------------
-- 1. [H-5] meal_plan 日付範囲 DoS ガード
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000003', 'role', 'authenticated')::text, true);
set local role authenticated;

select throws_ok($$select * from public.meal_plan(null, date '2026-12-01')$$, '23502', null,
  '[H-5] meal_plan: p_from が null は拒否される');
select throws_ok($$select * from public.meal_plan(date '2026-12-01', null)$$, '23502', null,
  '[H-5] meal_plan: p_to が null は拒否される');
select throws_ok($$select * from public.meal_plan(date '2026-12-10', date '2026-12-09')$$, '23514', null,
  '[H-5] meal_plan: p_to < p_from は拒否される');
select throws_ok($$select * from public.meal_plan(date '2026-12-01', date '2027-02-02')$$, '23514', null,
  '[H-5] meal_plan: 63 日（62 日超）の範囲は拒否される');
select lives_ok($$select * from public.meal_plan(date '2026-12-01', date '2027-02-01')$$,
  '[H-5] meal_plan: ちょうど 62 日差（63 日分）は許可される');
select is((select count(*) from public.meal_plan(date '2026-12-01', date '2026-12-01')), 3::bigint,
  '[H-5] meal_plan: 通常の 1 日計算は従来通り 3 食を返す');
reset role;

-- 無効化されたユーザーからは利用者が見えない（SECURITY INVOKER 維持）
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.meal_plan(date '2026-12-01', date '2026-12-01')), 0::bigint,
  '[H-5] meal_plan: 無効化されたユーザーには利用者が見えない（RLS 維持）');
reset role;

set local role anon;
select throws_ok($$select * from public.meal_plan(date '2026-12-01', date '2026-12-01')$$, '42501', null,
  '[H-5] meal_plan: 匿名は呼び出せない');
reset role;

-- ------------------------------------------------------------
-- 2. [M-4] temporary_change 有効マスタ検証
-- ------------------------------------------------------------
update public.side_forms set is_active = false where id = (select sf_mixer from m);
update public.soup_forms set is_active = false where id = (select sp_none from m);
update public.cooking_types set is_active = false where id = (select ct_porridge from m);
update public.portion_sizes set is_active = false where id = (select ps_large from m);

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;

select throws_ok($$select public.submit_request(
  'temporary_change', (select id from r), '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(0), 'asa', pg_temp.jd(1), 'yoru',
  jsonb_build_object('profile', jsonb_build_object(
    'staple_cooking_type_id', (select ct_normal from m), 'staple_portion_size_id', (select ps_normal from m),
    'side_form_id', (select sf_mixer from m), 'soup_form_id', (select sp_gu from m))), null
)$$, '23503', null, '[M-4] temporary_change: 無効な副食マスタは送信できない');

select throws_ok($$select public.submit_request(
  'temporary_change', (select id from r), '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(0), 'asa', pg_temp.jd(1), 'yoru',
  jsonb_build_object('profile', jsonb_build_object(
    'staple_cooking_type_id', (select ct_normal from m), 'staple_portion_size_id', (select ps_normal from m),
    'side_form_id', (select sf_normal from m), 'soup_form_id', (select sp_none from m))), null
)$$, '23503', null, '[M-4] temporary_change: 無効な汁物マスタは送信できない');

select throws_ok($$select public.submit_request(
  'temporary_change', (select id from r), '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(0), 'asa', pg_temp.jd(1), 'yoru',
  jsonb_build_object('profile', jsonb_build_object(
    'staple_cooking_type_id', (select ct_porridge from m), 'staple_portion_size_id', (select ps_normal from m),
    'side_form_id', (select sf_normal from m), 'soup_form_id', (select sp_gu from m))), null
)$$, '23503', null, '[M-4] temporary_change: 無効な炊き方マスタは送信できない');

select throws_ok($$select public.submit_request(
  'temporary_change', (select id from r), '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(0), 'asa', pg_temp.jd(1), 'yoru',
  jsonb_build_object('profile', jsonb_build_object(
    'staple_cooking_type_id', (select ct_normal from m), 'staple_portion_size_id', (select ps_large from m),
    'side_form_id', (select sf_normal from m), 'soup_form_id', (select sp_gu from m))), null
)$$, '23503', null, '[M-4] temporary_change: 無効な量マスタは送信できない');

select throws_ok($$select public.submit_request(
  'temporary_change', (select id from r), '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(0), 'asa', pg_temp.jd(1), 'yoru',
  jsonb_build_object('profile', jsonb_build_object(
    'staple_cooking_type_id', (select ct_normal from m), 'staple_portion_size_id', (select ps_normal from m),
    'side_form_id', gen_random_uuid(), 'soup_form_id', (select sp_gu from m))), null
)$$, '23503', null, '[M-4] temporary_change: 存在しないマスタは送信できない');

-- 有効なマスタで送信 → 承認前に無効化すると承認が失敗する
select lives_ok($$select public.submit_request(
  'temporary_change', (select id from r), '00000000-0000-0000-0000-0000000005a1'::uuid,
  pg_temp.jd(0), 'asa', pg_temp.jd(1), 'yoru',
  jsonb_build_object('profile', jsonb_build_object(
    'staple_cooking_type_id', (select ct_normal from m), 'staple_portion_size_id', (select ps_normal from m),
    'side_form_id', (select sf_kizami from m), 'soup_form_id', (select sp_gu from m))), '有効マスタ'
)$$, '[M-4] temporary_change: 有効なマスタなら送信できる');
reset role;

update public.side_forms set is_active = false where id = (select sf_kizami from m);

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000003', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.approve_request((select id from public.requests where kind = 'temporary_change' and status = 'pending' limit 1))$$,
  '23503', null, '[M-4] temporary_change: 承認前にマスタが無効化されていたら承認できない');
reset role;

update public.side_forms set is_active = true where id = (select sf_kizami from m);

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000003', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.approve_request((select id from public.requests where kind = 'temporary_change' and status = 'pending' limit 1))$$,
  '[M-4] temporary_change: マスタが有効なら承認できる');
reset role;

-- 後続テストのためマスタを有効に戻す
update public.portion_sizes set is_active = true where id = (select ps_large from m);

-- ------------------------------------------------------------
-- 3. [M-4] save_staple_portions 原子一括保存 RPC
-- ------------------------------------------------------------
set local role anon;
select throws_ok($$select public.save_staple_portions('[]'::jsonb)$$, '42501', null,
  '[M-4] save_staple_portions: 匿名は実行できない');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.save_staple_portions('[]'::jsonb)$$, '42501', null,
  '[M-4] save_staple_portions: 介護施設（facility）は実行できない');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.save_staple_portions('[]'::jsonb)$$, '42501', null,
  '[M-4] save_staple_portions: 無効化されたユーザーは実行できない');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000003', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 正常系: 更新（小数対応）と削除（grams: null）を 1 回で実行
select lives_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_soft from m), 'amount_id', (select ps_normal from m), 'grams', 145.5),
  jsonb_build_object('staple_id', (select ct_soft from m), 'amount_id', (select ps_large from m), 'grams', null)
))$$, '[M-4] save_staple_portions: 厨房は一括で更新・削除できる');

select is((select grams from public.staple_portions where cooking_type_id = (select ct_soft from m) and portion_size_id = (select ps_normal from m)),
  145.5, '[M-4] save_staple_portions: 提供量（小数 1 位）が更新される');
select is((select count(*) from public.staple_portions where cooking_type_id = (select ct_soft from m) and portion_size_id = (select ps_large from m)),
  0::bigint, '[M-4] save_staple_portions: grams=null の組は削除される');

-- 削除した組を新規挿入できる
select lives_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_soft from m), 'amount_id', (select ps_large from m), 'grams', 190)
))$$, '[M-4] save_staple_portions: 存在しない組を新規作成できる');
select is((select grams from public.staple_portions where cooking_type_id = (select ct_soft from m) and portion_size_id = (select ps_large from m)),
  190.0, '[M-4] save_staple_portions: 新規作成した提供量が保存される');

-- 水の量（Issue #5）: 米と一緒に保存できる。省略・null は未設定
select lives_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_soft from m), 'amount_id', (select ps_large from m), 'grams', 190, 'water_ml', 380.46)
))$$, '[水] save_staple_portions: 米と水を一緒に保存できる');
select is((select water_ml from public.staple_portions where cooking_type_id = (select ct_soft from m) and portion_size_id = (select ps_large from m)),
  380.5, '[水] save_staple_portions: 水の量（小数 1 位に丸める）が保存される');
select lives_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_soft from m), 'amount_id', (select ps_large from m), 'grams', 190)
))$$, '[水] save_staple_portions: water_ml を省略できる');
select is((select water_ml from public.staple_portions where cooking_type_id = (select ct_soft from m) and portion_size_id = (select ps_large from m)),
  null::numeric, '[水] save_staple_portions: water_ml を省略すると、未設定に戻る');
select throws_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_soft from m), 'amount_id', (select ps_large from m), 'grams', 190, 'water_ml', 0)
))$$, '23514', null, '[水] save_staple_portions: water_ml=0 は拒否される');
select throws_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_soft from m), 'amount_id', (select ps_large from m), 'grams', 190, 'water_ml', 5001)
))$$, '23514', null, '[水] save_staple_portions: 5000 超の water_ml は拒否される');
select throws_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_soft from m), 'amount_id', (select ps_large from m), 'grams', 190, 'water_ml', '200')
))$$, '23514', null, '[水] save_staple_portions: 数値以外の water_ml は拒否される');
select lives_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_soft from m), 'amount_id', (select ps_large from m), 'grams', null, 'water_ml', 380)
))$$, '[水] save_staple_portions: grams=null の組は、水があっても削除される');
select is((select count(*) from public.staple_portions where cooking_type_id = (select ct_soft from m) and portion_size_id = (select ps_large from m)),
  0::bigint, '[水] save_staple_portions: 削除すると、水も一緒に消える');
-- 後続のテストのために、元（190 g）に戻す
select lives_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_soft from m), 'amount_id', (select ps_large from m), 'grams', 190)
))$$, '[水] save_staple_portions: 削除した組を、作り直せる');

-- 入力検証
select throws_ok($$select public.save_staple_portions(null)$$, '23514', null,
  '[M-4] save_staple_portions: null は拒否される');
select throws_ok($$select public.save_staple_portions('{}'::jsonb)$$, '23514', null,
  '[M-4] save_staple_portions: 配列以外は拒否される');
select throws_ok($$select public.save_staple_portions(
  (select jsonb_agg(jsonb_build_object('staple_id', (select ct_normal from m), 'amount_id', (select ps_normal from m), 'grams', 160))
     from generate_series(1, 201))
)$$, '23514', null, '[M-4] save_staple_portions: 201 件（上限 200 超）は拒否される');
select throws_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_normal from m), 'amount_id', (select ps_normal from m), 'grams', 0)
))$$, '23514', null, '[M-4] save_staple_portions: grams=0 は拒否される');
select throws_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_normal from m), 'amount_id', (select ps_normal from m), 'grams', -1)
))$$, '23514', null, '[M-4] save_staple_portions: 負の grams は拒否される');
select throws_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_normal from m), 'amount_id', (select ps_normal from m), 'grams', 2001)
))$$, '23514', null, '[M-4] save_staple_portions: 2000 超の grams は拒否される');
select throws_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', gen_random_uuid(), 'amount_id', (select ps_normal from m), 'grams', 150)
))$$, '23503', null, '[M-4] save_staple_portions: 存在しない staple_id は拒否される');
select throws_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_normal from m), 'amount_id', gen_random_uuid(), 'grams', 150)
))$$, '23503', null, '[M-4] save_staple_portions: 存在しない amount_id は拒否される');

-- 原子性: 2 件目で失敗すると 1 件目の変更もロールバックされる
select throws_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_soft from m), 'amount_id', (select ps_normal from m), 'grams', 177),
  jsonb_build_object('staple_id', gen_random_uuid(),   'amount_id', (select ps_normal from m), 'grams', 150)
))$$, '23503', null, '[M-4] save_staple_portions: 途中の項目で失敗すると例外になる');
select is((select grams from public.staple_portions where cooking_type_id = (select ct_soft from m) and portion_size_id = (select ps_normal from m)),
  145.5, '[M-4] save_staple_portions: 失敗時は 1 件目の更新もロールバックされる（原子性）');
reset role;

-- owner も実行できる
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.save_staple_portions(jsonb_build_array(
  jsonb_build_object('staple_id', (select ct_soft from m), 'amount_id', (select ps_normal from m), 'grams', 155)
))$$, '[M-4] save_staple_portions: owner も保存できる');
reset role;

-- ------------------------------------------------------------
-- 4. [M-3] 監査証跡（updated_by + audit_logs + トリガー）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;

select lives_ok($$update public.residents set room = 205 where id = (select id from r)$$,
  '[M-3] 介護施設は利用者の部屋を更新できる');
select is((select updated_by from public.residents where id = (select id from r)),
  '00000000-0000-0000-0000-000000000002'::uuid,
  '[M-3] residents 更新時に updated_by が auth.uid() で自動記録される');
select throws_ok($$update public.residents set updated_by = '00000000-0000-0000-0000-000000000001' where id = (select id from r)$$,
  '42501', null, '[M-3] updated_by はクライアントから直接指定・詐称できない');
select is((select count(*) from public.audit_logs), 0::bigint,
  '[M-3] audit_logs: 介護施設（facility）は監査ログを閲覧できない');
reset role;

-- 厨房が余りを登録・変更（アレルゲン変更含む）
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000003', 'role', 'authenticated')::text, true);
set local role authenticated;

select lives_ok($$select public.register_leftover(
  '監査テスト余り', 2, date '2099-06-19',
  jsonb_build_object('status', 'present', 'allergen_ids', jsonb_build_array((select al_egg from m)))
)$$, '[M-3] 厨房が余りを登録');

select lives_ok($$select public.update_leftover(
  (select id from public.leftovers where name = '監査テスト余り'),
  '監査テスト余り（更新）', 2, date '2099-06-24',
  jsonb_build_object('status', 'present', 'allergen_ids', jsonb_build_array((select al_milk from m)))
)$$, '[M-3] 厨房が余りとアレルゲンを更新');

select is((select updated_by from public.leftovers where name = '監査テスト余り（更新）'),
  '00000000-0000-0000-0000-000000000003'::uuid,
  '[M-3] leftovers 更新時に updated_by が auth.uid() で自動記録される');
select is((select count(*) from public.audit_logs), 0::bigint,
  '[M-3] audit_logs: 厨房（kitchen）は監査ログを閲覧できない');
reset role;

-- owner が監査ログを確認 & 改ざん・削除不可を確認
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

select is((select count(*) from public.audit_logs where table_name = 'residents' and action = 'UPDATE'
            and record_id = (select id from r) and actor_id = '00000000-0000-0000-0000-000000000002'
            and old_data ->> 'room' = '101' and new_data ->> 'room' = '205'),
  1::bigint, '[M-3] audit_logs: residents の直接 UPDATE が前後データ・actor_id つきで記録される');

select is((select count(*) from public.audit_logs where table_name = 'leftovers' and action = 'UPDATE'
            and actor_id = '00000000-0000-0000-0000-000000000003'
            and old_data ->> 'name' = '監査テスト余り' and new_data ->> 'name' = '監査テスト余り（更新）'),
  1::bigint, '[M-3] audit_logs: leftovers の UPDATE が記録される');

select ok((select count(*) >= 1 from public.audit_logs where table_name = 'leftover_allergens' and action = 'DELETE'
            and actor_id = '00000000-0000-0000-0000-000000000003'),
  '[M-3] audit_logs: leftover_allergens の DELETE が記録される');

select ok((select count(*) >= 2 from public.audit_logs where table_name = 'leftover_allergens' and action = 'INSERT'
            and actor_id = '00000000-0000-0000-0000-000000000003'),
  '[M-3] audit_logs: leftover_allergens の INSERT が記録される');

select throws_ok($$insert into public.audit_logs (table_name, record_id, action)
  values ('residents', gen_random_uuid(), 'UPDATE')$$,
  '42501', null, '[M-3] audit_logs: owner でも直接 INSERT できない（追記専用）');
select throws_ok($$update public.audit_logs set action = 'DELETE'$$,
  '42501', null, '[M-3] audit_logs: owner でも UPDATE できない（改ざん防止）');
select throws_ok($$delete from public.audit_logs$$,
  '42501', null, '[M-3] audit_logs: owner でも DELETE できない（削除防止）');
reset role;

-- 無効化ユーザー・匿名は監査ログを見られない
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.audit_logs), 0::bigint,
  '[M-3] audit_logs: 無効化ユーザーは監査ログを見られない');
reset role;

set local role anon;
select throws_ok($$select * from public.audit_logs$$, '42501', null,
  '[M-3] audit_logs: 匿名は監査ログを読めない');
reset role;

-- ------------------------------------------------------------
-- 5. [M-4] 自由記述列の文字数上限 CHECK 制約
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;

select throws_ok($$update public.residents set family_name = repeat('あ', 101) where id = (select id from r)$$,
  '23514', null, '[M-4] residents.family_name: 101 文字は拒否される');
-- 階・部屋番号は数値。文字数ではなく、範囲で守る
select throws_ok($$update public.residents set room = 100000 where id = (select id from r)$$,
  '23514', null, '[数値化] residents.room: 99999 を超える値は拒否される');
select throws_ok($$update public.residents set room = 0 where id = (select id from r)$$,
  '23514', null, '[数値化] residents.room: 0 は拒否される');
select throws_ok($$update public.residents set room = -1 where id = (select id from r)$$,
  '23514', null, '[数値化] residents.room: マイナス値は拒否される');
select lives_ok($$update public.residents set room = 99999 where id = (select id from r)$$,
  '[数値化] residents.room: 99999 は許可される');
select throws_ok($$update public.residents set floor = -1 where id = (select id from r)$$,
  '23514', null, '[数値化] residents.floor: マイナス値は拒否される');
select throws_ok($$update public.residents set floor = 0 where id = (select id from r)$$,
  '23514', null, '[数値化] residents.floor: 0 は拒否される');
select throws_ok($$update public.residents set floor = 100 where id = (select id from r)$$,
  '23514', null, '[数値化] residents.floor: 99 を超える値は拒否される');
select lives_ok($$update public.residents set floor = 99 where id = (select id from r)$$,
  '[数値化] residents.floor: 99 は許可される');
select lives_ok($$update public.residents set floor = null, room = null where id = (select id from r)$$,
  '[数値化] residents.floor / room: 未設定（null）は許可される');
select throws_ok($$insert into public.utensils (name) values (repeat('箸', 101))$$,
  '23514', null, '[M-4] utensils.name: 101 文字は拒否される');
select lives_ok($$insert into public.utensils (name) values (repeat('箸', 100))$$,
  '[M-4] utensils.name: ちょうど 100 文字は許可される');
select throws_ok($$insert into public.staff (name) values (repeat('職', 101))$$,
  '23514', null, '[M-4] staff.name: 101 文字は拒否される');
select throws_ok($$select public.submit_request(
  'cancellation', (select id from r), '00000000-0000-0000-0000-0000000005a1'::uuid,
  date '2099-10-08', 'asa', null, null, '{}'::jsonb, repeat('め', 1001)
)$$, '23514', null, '[M-4] requests.memo: 1001 文字は拒否される');
select throws_ok($$select public.submit_request(
  'allergy_change', (select id from r), '00000000-0000-0000-0000-0000000005a1'::uuid,
  null, null, null, null,
  jsonb_build_object('allergy', jsonb_build_object('status', 'present', 'allergen_ids', jsonb_build_array((select al_egg from m)), 'note', repeat('補', 1001))),
  null
)$$, '23514', null, '[M-4] residents.allergy_note: 1001 文字は拒否される');
select throws_ok($$select public.submit_request(
  'diet_change', (select id from r), '00000000-0000-0000-0000-0000000005a1'::uuid,
  date '2099-11-08', 'asa', null, null,
  jsonb_build_object('profile', jsonb_build_object(
    'staple_cooking_type_id', (select ct_normal from m),
    'staple_portion_size_id', (select ps_normal from m),
    'side_form_id', (select sf_normal from m),
    'soup_form_id', (select sp_gu from m),
    'card_note', repeat('特', 1001)
  )),
  null
)$$, '23514', null, '[M-4] diet_profiles.card_note: 1001 文字は拒否される');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000003', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$insert into public.cooking_types (name, card_label) values ('長表記テスト', repeat('表', 51))$$,
  '23514', null, '[M-4] cooking_types.card_label: 51 文字は拒否される');
select throws_ok($$select public.register_leftover(repeat('商', 101), 1, date '2099-06-10', '{"status":"none"}'::jsonb)$$,
  '23514', null, '[M-4] leftovers.name: 101 文字は拒否される');
select throws_ok($$select public.register_leftover('長メモ余り', 1, date '2099-06-10', '{"status":"none"}'::jsonb, 'other', repeat('メ', 1001))$$,
  '23514', null, '[M-4] leftovers.note: 1001 文字は拒否される');
reset role;

-- ------------------------------------------------------------
-- 6. [Low] notification_reads_select（無効ユーザー遮断）と record_card_prints サイズ上限
-- ------------------------------------------------------------
-- 先に有効な厨房ユーザーが既存の通知（セクション 2 の temporary_change で作成済み）を既読にする
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000003', 'role', 'authenticated')::text, true);
set local role authenticated;
select ok(public.mark_notifications_read() >= 1, '[Low] 有効な厨房ユーザーは通知を既読にできる');
select ok((select count(*) >= 1 from public.notification_reads), '[Low] 有効なユーザーは自分の既読記録を読める');

-- record_card_prints: 4096 バイト超の 1 件は拒否、通常サイズは許可
select throws_ok($$select public.record_card_prints(jsonb_build_array(jsonb_build_object(
  'resident_id', (select id from r),
  'effective_from', '2026-12-01',
  'content', jsonb_build_object('note', repeat('a', 4100)),
  'content_key', 'oversized-key'
)))$$, '23514', null, '[Low] record_card_prints: 4096 バイト超の JSONB エントリは拒否される');
select is((select count(*) from public.card_prints where content_key = 'oversized-key'), 0::bigint,
  '[Low] record_card_prints: サイズ超過時は何も保存されない');

select is(public.record_card_prints(jsonb_build_array(jsonb_build_object(
  'resident_id', (select id from r),
  'effective_from', '2026-12-01',
  'content', jsonb_build_object('staple', '普通'),
  'content_key', 'normal-key'
))), 1, '[Low] record_card_prints: 4096 バイト以内の通常エントリは記録できる');
reset role;

-- 厨房ユーザーを無効化すると、自分の既読記録も見えなくなる
update public.profiles set is_active = false where id = '00000000-0000-0000-0000-000000000003';

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000003', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.notification_reads), 0::bigint,
  '[Low] notification_reads_select: 無効化されたユーザーは自分の既読記録も読めない');
reset role;

select * from finish();
rollback;
