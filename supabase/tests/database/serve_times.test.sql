-- 食事の提供時刻・入所/退所の時刻・入所期間外の食事の変更の拒否のテスト
--   日付は、今日（JST）からの相対日付（jd(n)）。固定の日付にすると、実行する日によって、結果が変わる
begin;
select no_plan();

create function pg_temp.jd(n int) returns date language sql stable
as $$ select (now() at time zone 'Asia/Tokyo')::date + n $$;

-- ------------------------------------------------------------
-- 準備
-- ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner1@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test');

insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-000000000001', 'オーナー',   'owner'),
  ('00000000-0000-0000-0000-000000000002', '介護施設',   'facility'),
  ('00000000-0000-0000-0000-000000000004', '厨房',       'kitchen');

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
select 'porridge', jsonb_build_object(
  'staple_cooking_type_id', (select id from public.cooking_types where name = '粥'),
  'staple_portion_size_id', (select id from public.portion_sizes where name = '少なめ'),
  'side_form_id',          (select id from public.side_forms    where name = 'きざみ'),
  'soup_form_id',          (select id from public.soup_forms    where name = '具あり'));
insert into aj (k, j) values ('none', jsonb_build_object('status', 'none'));

-- ------------------------------------------------------------
-- 1. 提供時刻の設定（既定値・順序・変更できる人）
-- ------------------------------------------------------------
select is((select string_agg(serve_time::text, '/' order by meal) from public.meal_serve_times),
  '07:30:00/12:00:00/18:00:00', '提供時刻の既定値は、朝 07:30・昼 12:00・夕 18:00');
select is((select count(*) from public.meal_serve_times), 3::bigint, '提供時刻は、食事（朝・昼・夕）ごとに 1 行');
select fk_ok('public', 'meal_serve_times', 'settings_id', 'public', 'app_settings', 'id', '提供時刻は、app_settings を親にしている');
select throws_ok($$insert into public.meal_serve_times (settings_id, meal, serve_time) values (false, 'asa', '06:00')$$, '23503', null, '親の設定がない行（settings_id が false）は、作れない');
select throws_ok($$insert into public.meal_serve_times (meal, serve_time) values ('asa', '06:00')$$, '23505', null, '同じ食事の行は、2 つ作れない');

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.update_serve_times('08:00', '12:00', '18:00')$$,
  '42501', null, '【権限】厨房は、提供時刻を変えられない');
with u as (update public.meal_serve_times set serve_time = '08:00' returning 1)
select is((select count(*) from u), 0::bigint, '【権限】厨房は、提供時刻の表を、直接も変更できない（0 行）');
select is((select count(*) from public.meal_serve_times), 3::bigint, '【権限】厨房も、提供時刻は、読める');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
-- 食事をまたぐ順序は、コミットのときに見る（deferred）。このテストは、コミットしないので、その場で見る
set constraints public.meal_serve_times_order_check immediate;
select throws_ok($$select public.update_serve_times('07:30', '07:00', '18:00')$$,
  '23514', null, '昼が朝より前の設定は、保存できない');
select throws_ok($$select public.update_serve_times('07:30', '12:00', '12:00')$$,
  '23514', null, '夕が昼と同じ時刻の設定は、保存できない');
select lives_ok($$select public.update_serve_times('08:00', '12:00', '18:00')$$,
  'オーナーは、提供時刻を変えられる');
-- 全部を入れ替える更新は、途中の状態に関係なく、通る（1 回の更新で、全食を書き換える）
select lives_ok($$select public.update_serve_times('13:00', '14:00', '19:00')$$,
  'オーナーは、すべての食事の時刻を、一度に変えられる（朝を昼の元の時刻より後にしても、通る）');
select lives_ok($$select public.update_serve_times('08:00', '12:00', '18:00')$$, 'もとに戻せる');
set constraints public.meal_serve_times_order_check deferred;
select throws_ok($$insert into public.meal_serve_times (meal, serve_time) values ('asa', '06:00')$$,
  '42501', null, '行の追加は、誰にもできない');
reset role;
select is((select serve_time::text from public.meal_serve_times where meal = 'asa'), '08:00:00', '変えた提供時刻が、保存される');
update public.meal_serve_times set serve_time = '07:30' where meal = 'asa';

-- ------------------------------------------------------------
-- 2. 時刻から、最初/最後の食事を決める（ちょうどの時刻は、その食事を含む）
-- ------------------------------------------------------------
select is((select slot_date::text || '/' || slot_meal::text from private.resolve_stay_slot(date '2030-01-10', time '07:30', 'start')), '2030-01-10/asa', '入所 07:30 → 朝から');
select is((select slot_date::text || '/' || slot_meal::text from private.resolve_stay_slot(date '2030-01-10', time '07:31', 'start')), '2030-01-10/hiru', '入所 07:31 → 昼から');
select is((select slot_date::text || '/' || slot_meal::text from private.resolve_stay_slot(date '2030-01-10', time '18:00', 'start')), '2030-01-10/yoru', '入所 18:00 → 夕から');
select is((select slot_date::text || '/' || slot_meal::text from private.resolve_stay_slot(date '2030-01-10', time '18:01', 'start')), '2030-01-11/asa', '入所 18:01（夕食のあと） → 翌日の朝から');
select is((select slot_date::text || '/' || slot_meal::text from private.resolve_stay_slot(date '2030-01-10', time '07:29', 'end')), '2030-01-09/yoru', '退所 07:29（朝食の前） → 前日の夕まで');
select is((select slot_date::text || '/' || slot_meal::text from private.resolve_stay_slot(date '2030-01-10', time '07:30', 'end')), '2030-01-10/asa', '退所 07:30 → 朝まで');
select is((select slot_date::text || '/' || slot_meal::text from private.resolve_stay_slot(date '2030-01-10', time '12:00', 'end')), '2030-01-10/hiru', '退所 12:00 → 昼まで');
select is((select slot_date::text || '/' || slot_meal::text from private.resolve_stay_slot(date '2030-01-10', time '23:59', 'end')), '2030-01-10/yoru', '退所 23:59 → 夕まで');

-- ------------------------------------------------------------
-- 3. 入所・退所は、時刻から食事が決まる。食事を手で渡しても、使わない。時刻は必須
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.submit_new_resident('時刻', 'なし', null, null, date '1940-04-01', null, null, pg_temp.jd(20), null,
  (select j from pj where k='basic'), (select j from aj where k='none'), '00000000-0000-0000-0000-0000000005a1'::uuid, null)$$,
  '23502', null, '入所の時刻がない新規登録は、送れない');
select lives_ok($$select public.submit_new_resident('入所', '夜', null, null, date '1940-04-01', null, null, pg_temp.jd(20), time '19:00',
  (select j from pj where k='basic'), (select j from aj where k='none'), '00000000-0000-0000-0000-0000000005a1'::uuid, null)$$,
  '夕食のあとの入所の新規登録は、送れる');
reset role;
select is((select start_date::text || '/' || start_meal::text || '/' || start_time::text from public.residency_periods p join public.residents r on r.id = p.resident_id where r.name = '入所 夜'),
  (pg_temp.jd(21))::text || '/asa/19:00:00', '入所 19:00 → 翌日の朝から。時刻も残る');
select is((select start_date::text || '/' || start_meal::text from public.requests where kind = 'admission' and start_date = pg_temp.jd(21)),
  (pg_temp.jd(21))::text || '/asa', '依頼にも、時刻から決まった食事が残る');

-- 既に入所中の利用者 X（30 日前の朝から）
select private.admit_resident('X 退所', null, null, null, pg_temp.jd(-30), 'asa',
  (select j from pj where k = 'basic'), (select j from aj where k = 'none'));

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.submit_request('discharge', (select id from public.residents where name = 'X 退所'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, null, null, pg_temp.jd(5), 'yoru', '{}'::jsonb, null)$$,
  '23502', null, '退所の時刻がない退所は、送れない（食事を渡しても、時刻の代わりにならない）');
select throws_ok($$select public.submit_request('discharge', (select id from public.residents where name = 'X 退所'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, null, null, pg_temp.jd(5), 'yoru', jsonb_build_object('time', '25:00'), null)$$,
  '23502', null, '形式が正しくない時刻の退所は、送れない');
-- 退所前に、承認待ちの変更を 1 つ出しておく（承認時の再検査のテストに使う）
select lives_ok($$select public.submit_request('diet_change', (select id from public.residents where name = 'X 退所'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(3), 'asa', null, null, jsonb_build_object('profile', (select j from pj where k = 'porridge')), null)$$,
  '入所中の利用者の食箋の変更は、送れる');
-- 退所は、食事に 'yoru' を渡しても、時刻 07:30 から、朝までに決まる
select lives_ok($$select public.submit_request('discharge', (select id from public.residents where name = 'X 退所'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, null, null, pg_temp.jd(5), 'yoru', jsonb_build_object('time', '07:30'), null)$$,
  '退所（時刻つき）は、送れる');
reset role;
select is((select end_date::text || '/' || end_meal::text || '/' || end_time::text from public.residency_periods p join public.residents r on r.id = p.resident_id where r.name = 'X 退所'),
  (pg_temp.jd(5))::text || '/asa/07:30:00', '【手指定なし】渡した食事（夕）は使われず、時刻から、朝までに決まる');

-- ------------------------------------------------------------
-- 4. 退所後・入所前の食事の変更は、断る（最後の食事 = jd(5) の朝）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.submit_request('cancellation', (select id from public.residents where name = 'X 退所'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(5), 'asa', pg_temp.jd(5), 'asa', '{}'::jsonb, null)$$,
  '最後の食事（朝）の欠食は、送れる');
select throws_ok($$select public.submit_request('cancellation', (select id from public.residents where name = 'X 退所'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(5), 'hiru', pg_temp.jd(5), 'hiru', '{}'::jsonb, null)$$,
  '23514', null, '【退所後】同じ日の昼の欠食は、送れない');
select throws_like($$select public.submit_request('cancellation', (select id from public.residents where name = 'X 退所'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(5), 'yoru', pg_temp.jd(5), 'yoru', '{}'::jsonb, null)$$,
  '退所後の食事は、変更できません（最後の提供は、%の朝食です）', '【退所後】同じ日の夕の欠食は、送れない。最後の提供が、分かる');
select throws_ok($$select public.submit_request('cancellation', (select id from public.residents where name = 'X 退所'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(6), 'asa', pg_temp.jd(6), 'asa', '{}'::jsonb, null)$$,
  '23514', null, '【退所後】翌日の欠食は、送れない');
select throws_ok($$select public.submit_request('cancellation', (select id from public.residents where name = 'X 退所'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(4), 'asa', pg_temp.jd(5), 'hiru', '{}'::jsonb, null)$$,
  '23514', null, '【退所後】期間の終わりが最後の食事より後ろにはみ出す欠食は、送れない');
select lives_ok($$select public.submit_request('cancellation', (select id from public.residents where name = 'X 退所'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(4), 'asa', pg_temp.jd(5), 'asa', '{}'::jsonb, null)$$,
  '期間が最後の食事までに収まる欠食は、送れる');
select throws_ok($$select public.submit_request('temporary_change', (select id from public.residents where name = 'X 退所'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(5), 'hiru', pg_temp.jd(6), 'yoru',
  jsonb_build_object('profile', (select j from pj where k = 'porridge')), null)$$,
  '23514', null, '【退所後】退所後の期間限定の変更は、送れない');
select throws_ok($$select public.submit_request('diet_change', (select id from public.residents where name = 'X 退所'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(6), 'asa', null, null, jsonb_build_object('profile', (select j from pj where k = 'porridge')), null)$$,
  '23514', null, '【退所後】退所後の基本食箋の変更は、送れない');
select throws_ok($$select public.submit_request('diet_change', (select id from public.residents where name = 'X 退所'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(5), 'yoru', null, null, jsonb_build_object('profile', (select j from pj where k = 'porridge')), null)$$,
  '23514', null, '【退所後】最後の食事のあとの夕から始まる基本食箋の変更は、送れない');
reset role;

-- 入所前の食事も、断る（入所は、jd(10) の昼から）
select private.admit_resident('Y 入所前', null, null, null, pg_temp.jd(10), 'hiru',
  (select j from pj where k = 'basic'), (select j from aj where k = 'none'));
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_like($$select public.submit_request('diet_change', (select id from public.residents where name = 'Y 入所前'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(10), 'asa', null, null, jsonb_build_object('profile', (select j from pj where k = 'porridge')), null)$$,
  '入所前の食事は、変更できません（入所は、%の昼食からです）', '【入所前】入所の日の朝からの変更は、送れない');
select lives_ok($$select public.submit_request('diet_change', (select id from public.residents where name = 'Y 入所前'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, pg_temp.jd(10), 'yoru', null, null, jsonb_build_object('profile', (select j from pj where k = 'porridge')), null)$$,
  '入所期間に入った食事（入所初日の夕）からの変更は、送れる');
reset role;

-- ------------------------------------------------------------
-- 5. 承認のときにも、入所期間を再検査する（出したあとに、入所期間が縮んだ場合）
--    X の変更（jd(3) の朝から、承認待ち）を、jd(2) の夕までの退所に縮めて、承認する
-- ------------------------------------------------------------
update public.residency_periods p set end_date = pg_temp.jd(2), end_meal = 'yoru', end_time = '18:00'
  from public.residents r where r.id = p.resident_id and r.name = 'X 退所';
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.approve_request((select id from public.requests where kind = 'diet_change' and start_date = pg_temp.jd(3) and status = 'pending'))$$,
  '23514', null, '【承認時】退所後になった変更は、承認できない');
select lives_ok($$select public.approve_request((select id from public.requests where kind = 'diet_change' and start_date = pg_temp.jd(10) and status = 'pending'))$$,
  '入所期間の中の変更は、承認できる');
reset role;

-- ------------------------------------------------------------
-- 6. 時刻の補完と、確定済みの食事の固定
-- ------------------------------------------------------------
insert into public.residents (family_name, given_name, allergy_status) values ('Z', '直接', 'unconfirmed');
insert into public.residency_periods (resident_id, start_date, start_meal, end_date, end_meal)
select id, pg_temp.jd(-90), 'hiru', pg_temp.jd(-60), 'yoru' from public.residents where name = 'Z 直接';
select is((select start_time::text || '/' || end_time::text from public.residency_periods p join public.residents r on r.id = p.resident_id where r.name = 'Z 直接'),
  '12:00:00/18:00:00', '時刻なしで入った入所期間は、その食事の提供時刻で、補われる');

update public.meal_serve_times set serve_time = '12:30' where meal = 'hiru';
select is((select start_meal::text || '/' || start_time::text from public.residency_periods p join public.residents r on r.id = p.resident_id where r.name = 'Z 直接'),
  'hiru/12:00:00', '【確定済み】提供時刻を変えても、確定した食事・時刻は、動かない');

select * from finish();
rollback;
