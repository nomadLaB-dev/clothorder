-- おやつ（基本食箋から切り離した、専用のデータ）のテスト
--   日付は、今日（JST）からの相対日付（jd(n)）。固定の日付にすると、実行する日によって、結果が変わる
begin;
select no_plan();

create function pg_temp.jd(n int) returns date language sql stable
as $$ select (now() at time zone 'Asia/Tokyo')::date + n $$;

-- ------------------------------------------------------------
-- 準備
-- ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test');

insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-000000000002', '介護施設', 'facility'),
  ('00000000-0000-0000-0000-000000000004', '厨房',     'kitchen');

insert into public.staff (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000005a1', '職員 A', true);

create temp table pj (k text primary key, j jsonb not null);
create temp table aj (k text primary key, j jsonb not null);
grant select on pj, aj to authenticated;

insert into pj (k, j)
select 'basic', jsonb_build_object(
  'staple_cooking_type_id', (select id from public.cooking_types where name = '軟飯'),
  'staple_portion_size_id', (select id from public.portion_sizes where name = '普通'),
  'side_form_id',          (select id from public.side_forms    where name = '普通'),
  'soup_form_id',          (select id from public.soup_forms    where name = '具あり'));
insert into pj (k, j)
select 'basic_snack', j || jsonb_build_object('snack', true) from pj where k = 'basic';
insert into aj (k, j) values ('none', jsonb_build_object('status', 'none'));

-- S1: おやつありで入所（30 日前の朝から）／ S2: おやつなしで入所／ S3: 退所済み（10 日前の夕まで）
select private.admit_resident('S1 あり', null, null, null, pg_temp.jd(-30), 'asa',
  (select j from pj where k = 'basic_snack'), (select j from aj where k = 'none'));
select private.admit_resident('S2 なし', null, null, null, pg_temp.jd(-30), 'asa',
  (select j from pj where k = 'basic'), (select j from aj where k = 'none'));
select private.admit_resident('S3 退所', null, null, null, pg_temp.jd(-30), 'asa',
  (select j from pj where k = 'basic_snack'), (select j from aj where k = 'none'));
update public.residency_periods set end_date = pg_temp.jd(-10), end_meal = 'yoru', end_time = '18:00'
 where resident_id = (select id from public.residents where family_name = 'S3');

-- ------------------------------------------------------------
-- 1. 入所のときの最初の設定
-- ------------------------------------------------------------
select is((select weekday_mask::int from public.snack_settings s join public.residents r on r.id = s.resident_id where r.family_name = 'S1'), 127,
  '入所の payload.profile.snack = true → 最初のおやつは「あり」');
select is((select weekday_mask::int from public.snack_settings s join public.residents r on r.id = s.resident_id where r.family_name = 'S2'), 0,
  'おやつの指定がなければ「なし」');
select is((select count(*) from information_schema.columns where table_schema = 'public' and column_name = 'snack'
             and table_name in ('diet_profiles', 'diet_profile_meals', 'meal_exceptions')), 0::bigint,
  '基本食箋・食事ごとの上書き・期間限定の変更には、おやつの列が、もう、ない');

-- ------------------------------------------------------------
-- 2. snack_plan: 入所中の日だけ。あり/なしは、設定の版で決まる
-- ------------------------------------------------------------
select is((select snack from public.snack_plan(pg_temp.jd(0), pg_temp.jd(0)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S1'), true, 'S1 は、今日、おやつあり');
select is((select snack from public.snack_plan(pg_temp.jd(0), pg_temp.jd(0)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S2'), false, 'S2 は、今日、おやつなし');
select is((select count(*) from public.snack_plan(pg_temp.jd(0), pg_temp.jd(0)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S3'), 0::bigint,
  '退所後の日は、行を返さない');
select is((select count(*) from public.snack_plan(pg_temp.jd(-10), pg_temp.jd(-10)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S3'), 1::bigint,
  '退所の最後の日（夕まで）は、入所中の日として、行を返す');
select throws_ok($$select * from public.snack_plan(pg_temp.jd(0), pg_temp.jd(100))$$, '23514', null, '取得できる期間は、62 日以内');
select throws_ok($$select * from public.snack_plan(pg_temp.jd(1), pg_temp.jd(0))$$, '23514', null, '終了日が開始より前の期間は、断る');

-- 食数の集計: おやつは、meal NULL の 1 行。入所中のあり、だけを数える
select is((select quantity from public.meal_counts(pg_temp.jd(0)) where dimension = 'snack' and meal is null), 1::bigint, '今日のおやつは、S1 の 1 人');
select is((select count(*) from public.meal_counts(pg_temp.jd(-5)) where dimension = 'snack' and quantity = 1), 1::bigint, '5 日前も、S1 の 1 人（S3 は、退所済み）');

-- ------------------------------------------------------------
-- 3. おやつの変更の依頼（承認が要る）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;

select lives_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S2'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(10), 'yoru', null, null, jsonb_build_object('weekdays', jsonb_build_array(1, 2, 3, 4, 5, 6, 7)), null)$$,
  '開始日だけ（ずっと）のおやつの変更は、送れる');
select lives_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S1'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(3), null, pg_temp.jd(5), null, jsonb_build_object('weekdays', jsonb_build_array()), null)$$,
  '期間限定のおやつの変更は、送れる');
select throws_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S1'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(3), null, null, null, '{}'::jsonb, null)$$,
  '23514', null, 'あり/なし（曜日）がない変更は、送れない');
select throws_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S1'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(3), null, null, null, jsonb_build_object('weekdays', 'yes'), null)$$,
  '23514', null, '曜日が、配列でない変更は、送れない');
select throws_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S1'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(5), null, pg_temp.jd(3), null, jsonb_build_object('weekdays', jsonb_build_array()), null)$$,
  '23514', null, '終了日が開始日より前の変更は、送れない');
select throws_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S1'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(-1), null, null, null, jsonb_build_object('weekdays', jsonb_build_array()), null)$$,
  null, null, '過去の日付の変更は、送れない');
select throws_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S3'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(2), null, null, null, jsonb_build_object('weekdays', jsonb_build_array()), null)$$,
  '23514', null, '退所後の日の変更は、送れない');
reset role;

select is((select status::text from public.requests where kind = 'snack_change' and end_date is null), 'pending', '承認が要るので、承認待ちになる');
select is((select start_meal::text || '/' || coalesce(end_meal::text, '-') from public.requests where kind = 'snack_change' and end_date is null), 'asa/-',
  '依頼の食事は、日の最初（朝）にそろう（終了日なし）');
select is((select start_meal::text || '/' || end_meal::text from public.requests where kind = 'snack_change' and end_date is not null), 'asa/yoru',
  '依頼の食事は、日の最初（朝）と最後（夕）にそろう（終了日あり）');
select is((select count(*) from public.snack_settings s join public.residents r on r.id = s.resident_id where r.family_name = 'S2'), 1::bigint,
  '承認前は、設定に反映されない');

-- 承認（厨房）
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.approve_request(id) from public.requests where kind = 'snack_change' and status = 'pending'$$, '厨房は、おやつの変更を承認できる');
reset role;

select is((select snack from public.snack_plan(pg_temp.jd(9), pg_temp.jd(9)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S2'), false, '開始日の前は、なしのまま');
select is((select weekday_mask::int from public.snack_settings s join public.residents r on r.id = s.resident_id where r.family_name = 'S2' and s.valid_from = pg_temp.jd(10)), 127,
  '承認で、新しい版が、開始日から入る');
select is((select snack from public.snack_plan(pg_temp.jd(10), pg_temp.jd(10)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S2'), true, '開始日から、おやつあり');
select is((select snack from public.snack_plan(pg_temp.jd(40), pg_temp.jd(40)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S2'), true, 'その後も、ずっと、おやつあり');

select is((select snack from public.snack_plan(pg_temp.jd(2), pg_temp.jd(2)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S1'), true, '期間の前は、基本のまま（あり）');
select is((select snack from public.snack_plan(pg_temp.jd(4), pg_temp.jd(4)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S1'), false, '期間限定（なし）が、基本より優先される');
select is((select snack from public.snack_plan(pg_temp.jd(5), pg_temp.jd(5)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S1'), false, '期間の最終日も、含む');
select is((select snack from public.snack_plan(pg_temp.jd(6), pg_temp.jd(6)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S1'), true, '期間のあとは、基本に戻る（あり）');
select is((select quantity from public.meal_counts(pg_temp.jd(4)) where dimension = 'snack' and meal is null), null::bigint, '期間限定でなしの日は、おやつの行が出ない（S1 もなし）');

-- 同じ日の期間限定は、最新に作ったものが勝つ
insert into public.snack_exceptions (resident_id, start_date, end_date, weekday_mask, created_at)
select id, pg_temp.jd(4), pg_temp.jd(4), 127, now() + interval '1 minute'
  from public.residents where family_name = 'S1';
select is((select snack from public.snack_plan(pg_temp.jd(4), pg_temp.jd(4)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S1'), true,
  '重なる期間限定は、最新に作ったものが勝つ');

-- 欠食とは、無関係
insert into public.meal_exceptions (resident_id, kind, start_date, start_meal, end_date, end_meal)
select id, 'cancellation', pg_temp.jd(7), 'asa', pg_temp.jd(7), 'yoru' from public.residents where family_name = 'S1';
select is((select snack from public.snack_plan(pg_temp.jd(7), pg_temp.jd(7)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S1'), true,
  '朝・昼・夕が全部欠食の日も、おやつは、独立して決まる');

-- ------------------------------------------------------------
-- 3b. 曜日ごとの あり/なし（payload.weekdays。1 = 月 … 7 = 日）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
-- ずっと: S2 は、月・水だけ あり（60 日後から）
select lives_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S2'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(60), null, null, null, jsonb_build_object('weekdays', jsonb_build_array(1, 3)), null)$$,
  '曜日つきの、ずっと のおやつの変更は、送れる');
-- 期間限定: S1 は、70〜76 日後の 7 日間、火だけ あり
select lives_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S1'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(70), null, pg_temp.jd(76), null, jsonb_build_object('weekdays', jsonb_build_array(2)), null)$$,
  '曜日つきの、期間限定のおやつの変更は、送れる');
-- 曜日が空: なし（期間限定。S1 の 80 日後の 1 日だけ）
select lives_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S1'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(80), null, pg_temp.jd(80), null, jsonb_build_object('weekdays', '[]'::jsonb), null)$$,
  '曜日が空（なし）の変更は、送れる');
select throws_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S1'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(60), null, null, null, jsonb_build_object('weekdays', jsonb_build_array(0)), null)$$,
  '23514', null, '曜日が 1〜7 の範囲外の変更は、送れない（0）');
select throws_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S1'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(60), null, null, null, jsonb_build_object('weekdays', jsonb_build_array(8)), null)$$,
  '23514', null, '曜日が 1〜7 の範囲外の変更は、送れない（8）');
select throws_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S1'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(60), null, null, null, jsonb_build_object('weekdays', jsonb_build_array(1.5)), null)$$,
  '23514', null, '曜日が整数でない変更は、送れない');
select throws_ok($$select public.submit_request('snack_change', (select id from public.residents where family_name = 'S1'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(60), null, null, null, jsonb_build_object('weekdays', jsonb_build_array('1')), null)$$,
  '23514', null, '曜日が数でない変更は、送れない');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.approve_request(id) from public.requests
  where kind = 'snack_change' and status = 'pending' and start_date in (pg_temp.jd(60), pg_temp.jd(70), pg_temp.jd(80))$$,
  '曜日つきの変更を承認できる');
reset role;

select is((select weekday_mask::int from public.snack_settings s join public.residents r on r.id = s.resident_id where r.family_name = 'S2' and s.valid_from = pg_temp.jd(60)), 5,
  'ずっと: 月・水 = 1 + 4 = 5');
select is((select count(*) from public.snack_plan(pg_temp.jd(60), pg_temp.jd(66)) p join public.residents r on r.id = p.resident_id
            where r.family_name = 'S2' and p.snack), 2::bigint, 'ずっと: 1 週間のうち、あり は 2 日');
select is((select bool_and(p.snack = (extract(isodow from p.plan_date) in (1, 3))) from public.snack_plan(pg_temp.jd(60), pg_temp.jd(66)) p
            join public.residents r on r.id = p.resident_id where r.family_name = 'S2'), true, 'ずっと: あり は、月・水の日だけ');
select is((select snack from public.snack_plan(pg_temp.jd(59), pg_temp.jd(59)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S2'),
  true, 'ずっと: 開始日の前は、前の版（S2 は 10 日後から毎日あり）のまま');
select is((select weekday_mask::int from public.snack_exceptions e join public.residents r on r.id = e.resident_id where r.family_name = 'S1' and e.start_date = pg_temp.jd(70)), 2,
  '期間限定: 火 = 2');
select is((select bool_and(p.snack = (extract(isodow from p.plan_date) = 2)) from public.snack_plan(pg_temp.jd(70), pg_temp.jd(76)) p
            join public.residents r on r.id = p.resident_id where r.family_name = 'S1'), true,
  '期間限定: S1 の基本は、毎日あり。期間中は、期間限定の曜日（火）だけが あり（基本に戻らない）');
select is((select snack from public.snack_plan(pg_temp.jd(77), pg_temp.jd(77)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S1'), true,
  '期間限定のあとは、基本に戻る（毎日あり）');
select is((select snack from public.snack_plan(pg_temp.jd(80), pg_temp.jd(80)) p join public.residents r on r.id = p.resident_id where r.family_name = 'S1'), false,
  '曜日が空の期間限定は、その日、なし');
select is((select weekday_mask::int from public.snack_exceptions e join public.residents r on r.id = e.resident_id where r.family_name = 'S1' and e.start_date = pg_temp.jd(80)), 0,
  '曜日が空 → 0（なし）');

-- ------------------------------------------------------------
-- 4. 読み取りの権限（有効なユーザー全員。書き込みは、関数だけ）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select ok((select count(*) from public.snack_settings) > 0, '厨房は、おやつの設定を読める');
select throws_ok($$insert into public.snack_settings (resident_id, valid_from, weekday_mask) select id, pg_temp.jd(20), 127 from public.residents limit 1$$,
  '42501', null, 'おやつの設定は、直接書き込めない');
reset role;

select * from finish();
rollback;
