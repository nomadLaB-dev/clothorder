-- 監査ログの拡張・提供記録・アーカイブ（issue #11）のテスト
--   1. 行の変更が、「誰が（ユーザー名・職員名）・何を・どの利用者に」つきで残る
--   2. ログイン / ログアウトの記録
--   3. 閲覧はシステム管理者だけ。追記専用
--   4. 提供記録（朝昼夕・おやつ）の確定
--   5. 3 か月を過ぎたログの、アーカイブへの移動
--   6. 定期処理（pg_cron）の登録
-- 日付は、今日（JST）からの相対日付（jd(n)）。固定の日付にすると、実行する日によって、結果が変わる。
begin;
select no_plan();

create function pg_temp.jd(n int) returns date language sql stable
as $$ select (now() at time zone 'Asia/Tokyo')::date + n $$;

-- このテストと関係のないデータ（開発用の利用者・ログなど）を、取り除く（テストの最後に、ロールバックされる）
delete from public.leftovers;
delete from public.residents;
delete from public.meal_records;
delete from public.meal_records_archive;
delete from public.audit_logs_archive;

-- ------------------------------------------------------------
-- 準備
-- ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner1@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test'),
  ('00000000-0000-0000-0000-000000000006', 'inactive@example.test');

insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-000000000001', 'オーナー太郎', 'owner', true),
  ('00000000-0000-0000-0000-000000000002', '施設花子',     'facility', true),
  ('00000000-0000-0000-0000-000000000004', '厨房次郎',     'kitchen', true),
  ('00000000-0000-0000-0000-000000000006', '無効なユーザー', 'owner', false);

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

insert into aj (k, j)
select 'none', jsonb_build_object('status', 'none');
insert into aj (k, j)
select 'egg', jsonb_build_object('status', 'present', 'allergen_ids', jsonb_build_array((select id from public.allergens where name = '卵')), 'note', '加熱すれば可');

-- 軟飯・普通の、炊く量
insert into public.staple_portions (cooking_type_id, portion_size_id, grams)
select (select id from public.cooking_types where name = '軟飯'), (select id from public.portion_sizes where name = '普通'), 150.0
on conflict (cooking_type_id, portion_size_id) do update set grams = 150.0;

-- M1: おやつ毎日あり・卵アレルギー・1 階 101 ／ M2: おやつなし ／ M3: 退所済み（10 日前の夕まで）
select private.admit_resident('M1 あり', null, 1, 101, pg_temp.jd(-30), 'asa', (select j from pj where k = 'basic_snack'), (select j from aj where k = 'egg'));
select private.admit_resident('M2 なし', null, 2, 201, pg_temp.jd(-30), 'asa', (select j from pj where k = 'basic'), (select j from aj where k = 'none'));
select private.admit_resident('M3 退所', null, 1, 102, pg_temp.jd(-30), 'asa', (select j from pj where k = 'basic_snack'), (select j from aj where k = 'none'));
update public.residency_periods set end_date = pg_temp.jd(-10), end_meal = 'yoru', end_time = '18:00'
 where resident_id = (select id from public.residents where family_name = 'M3');

-- M2 は、3 日前の昼が欠食
insert into public.meal_exceptions (resident_id, kind, start_date, start_meal, end_date, end_meal)
select id, 'cancellation', pg_temp.jd(-3), 'hiru', pg_temp.jd(-3), 'hiru' from public.residents where family_name = 'M2';

-- おやつの、期間限定: M2 は 3 日前だけ「あり」／ M1 は 2 日前だけ「なし」（基本より、期間限定が優先）
insert into public.snack_exceptions (resident_id, start_date, end_date, weekday_mask)
select id, pg_temp.jd(-3), pg_temp.jd(-3), 127 from public.residents where family_name = 'M2';
insert into public.snack_exceptions (resident_id, start_date, end_date, weekday_mask)
select id, pg_temp.jd(-2), pg_temp.jd(-2), 0 from public.residents where family_name = 'M1';

-- 準備で出たログは、消す（ここから先のログだけを、確かめる）
delete from public.audit_logs;

-- ------------------------------------------------------------
-- 1. 行の変更 → 誰が・何を・どの利用者に
-- ------------------------------------------------------------
-- 介護施設が、職員 A として、欠食の依頼を送る
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.submit_request('cancellation', (select id from public.residents where family_name = 'M1'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, (now() at time zone 'Asia/Tokyo')::date + 10, 'asa', null, null, '{}'::jsonb, null)$$,
  '介護施設は、職員を選んで、依頼を送れる');
-- 介護施設が、利用者の部屋を直接変更する
select lives_ok($$update public.residents set room = 105 where family_name = 'M1'$$, '介護施設は、利用者の部屋を変更できる');
reset role;

-- 厨房が、承認する
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.approve_request((select id from public.requests where kind = 'cancellation' and status = 'pending'))$$, '厨房は、依頼を承認できる');
reset role;

-- 職員の名前を、あとで変えても、ログの名前は、操作時点のまま
update public.staff set name = '職員 A（改名後）' where id = '00000000-0000-0000-0000-0000000005a1';

-- システム管理者が、確認する
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

select is((select actor_name || '/' || actor_role::text || '/' || staff_name from public.audit_logs
            where table_name = 'requests' and action = 'INSERT'),
  '施設花子/facility/職員 A', '【誰が】依頼の記録に、ログインのユーザー名・ロールと、職員マスタの名前の、両方が残る');
select is((select resident_id from public.audit_logs where table_name = 'requests' and action = 'INSERT'),
  (select id from public.residents where family_name = 'M1'), '【誰に】依頼の記録に、対象の利用者が残る');
select is((select staff_id from public.audit_logs where table_name = 'requests' and action = 'INSERT'),
  '00000000-0000-0000-0000-0000000005a1'::uuid, '依頼の記録に、職員の id が残る');
select is((select actor_name || '/' || coalesce(staff_name, '') from public.audit_logs where table_name = 'requests' and action = 'UPDATE'),
  '厨房次郎/職員 A', '承認の記録は、承認した人（厨房）の名前と、元の依頼の職員名が残る');
select is((select count(*) from public.audit_logs where table_name = 'staff' and action = 'UPDATE' and new_data ->> 'name' = '職員 A（改名後）'), 1::bigint,
  '職員マスタの変更も、残る');
select is((select staff_name from public.audit_logs where table_name = 'requests' and action = 'INSERT'), '職員 A',
  '職員の名前を、あとで変えても、過去のログは、操作時点の名前のまま');
select is((select resident_id from public.audit_logs where table_name = 'residents' and action = 'UPDATE'),
  (select id from public.residents where family_name = 'M1'), '利用者の変更は、その利用者が、resident_id に入る');
select is((select (old_data ->> 'room') || '→' || (new_data ->> 'room') from public.audit_logs where table_name = 'residents' and action = 'UPDATE'),
  '101→105', '変更の前後が残る');
reset role;

-- マスタ・設定の変更（システム管理者）
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$insert into public.restrictions (name) values ('ログ試験の制限')$$, 'システム管理者は、マスタを追加できる');
select lives_ok($$update public.restrictions set name = 'ログ試験の制限（改）' where name = 'ログ試験の制限'$$, 'システム管理者は、マスタを変更できる');
select lives_ok($$update public.restrictions set name = name where name = 'ログ試験の制限（改）'$$, '中身が同じ更新も、エラーにはならない');
select lives_ok($$update public.app_settings set facility_name = 'ログ試験の施設'$$, '施設の設定を変更する（主キーが boolean の表）');
select lives_ok($$select public.update_deadline_rules(6::smallint, 1::smallint, 12::smallint)$$, '締切の設定を変更する（複合キーの表）');
select lives_ok($$select public.update_serve_times(time '07:31', time '12:00', time '18:00')$$, '提供時刻を変更する（複合キーの表）');
reset role;
update public.staple_portions set grams = 155.0
 where cooking_type_id = (select id from public.cooking_types where name = '軟飯')
   and portion_size_id = (select id from public.portion_sizes where name = '普通');

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.audit_logs where table_name = 'restrictions' and action = 'INSERT' and actor_name = 'オーナー太郎'), 1::bigint, 'マスタの追加が、誰がつきで残る');
select is((select count(*) from public.audit_logs where table_name = 'restrictions' and action = 'UPDATE'), 1::bigint,
  '【ノイズ防止】中身が変わらない更新は、記録しない（変えた更新だけ、1 件）');
select is((select (old_data ->> 'name') || '→' || (new_data ->> 'name') from public.audit_logs where table_name = 'restrictions' and action = 'UPDATE'),
  'ログ試験の制限→ログ試験の制限（改）', 'マスタの変更の、前後が残る');
select is((select count(*) from public.audit_logs where table_name = 'app_settings' and record_id is null and new_data ->> 'facility_name' = 'ログ試験の施設'), 1::bigint,
  '施設の設定の変更が、record_id なしで残る（主キーが uuid でない表でも、落ちない）');
select ok((select count(*) >= 1 from public.audit_logs where table_name = 'deadline_rules' and record_id is null), '締切の設定の変更が残る');
select ok((select count(*) >= 1 from public.audit_logs where table_name = 'meal_serve_times' and record_id is null), '提供時刻の変更が残る');
select is((select count(*) from public.audit_logs where table_name = 'staple_portions' and action = 'UPDATE' and old_data ->> 'grams' = '150.0' and new_data ->> 'grams' = '155.0'), 1::bigint,
  '提供量の変更が残る（複合キーの表）');
reset role;

-- ------------------------------------------------------------
-- 2. ログイン / ログアウト
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.record_auth_event('login')$$, '有効なユーザーは、ログインを記録できる');
select lives_ok($$select public.record_auth_event('logout')$$, '有効なユーザーは、ログアウトを記録できる');
select throws_ok($$select public.record_auth_event('delete_everything')$$, '22023', null, '決まった種類以外は、記録できない');
select throws_ok($$select public.record_auth_event(null)$$, '22023', null, '種類が空では、記録できない');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000006', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.record_auth_event('login')$$, '42501', null, '無効なユーザーは、記録できない');
reset role;

select set_config('request.jwt.claims', '', true);
set local role anon;
select throws_ok($$select public.record_auth_event('login')$$, '42501', null, '匿名は、記録できない');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select actor_name || '/' || table_name || '/' || (record_id = actor_id)::text from public.audit_logs where action = 'LOGIN'),
  '施設花子/auth.users/true', 'ログインの記録: 誰が・いつ（本人の id で、他人の分は記録できない）');
select is((select count(*) from public.audit_logs where action = 'LOGOUT' and actor_id = '00000000-0000-0000-0000-000000000002'), 1::bigint, 'ログアウトの記録');
reset role;

-- ------------------------------------------------------------
-- 3. 閲覧はシステム管理者だけ。追記専用
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.audit_logs), 0::bigint, '介護施設には、操作ログが見えない');
select is((select count(*) from public.audit_logs_archive), 0::bigint, '介護施設には、アーカイブが見えない');
select is((select count(*) from public.meal_records), 0::bigint, '介護施設には、提供記録が見えない');
select is((select count(*) from public.meal_records_archive), 0::bigint, '介護施設には、提供記録のアーカイブが見えない');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.audit_logs), 0::bigint, '厨房には、操作ログが見えない');
select is((select count(*) from public.meal_records), 0::bigint, '厨房には、提供記録が見えない');
reset role;

set local role anon;
select throws_ok($$select count(*) from public.audit_logs$$, '42501', null, '匿名は、操作ログに触れない');
select throws_ok($$select count(*) from public.meal_records$$, '42501', null, '匿名は、提供記録に触れない');
reset role;

-- ------------------------------------------------------------
-- 4. 提供記録（朝昼夕・おやつ）
-- ------------------------------------------------------------
select throws_ok($$select private.record_daily_meals((now() at time zone 'Asia/Tokyo')::date)$$, '22023', null, '終わっていない日（今日）は、記録できない');
select throws_ok($$select private.record_daily_meals((now() at time zone 'Asia/Tokyo')::date + 1)$$, '22023', null, '未来の日は、記録できない');

-- 3 日前: M1 は 朝昼夕 + おやつ、M2 は 朝・夕 + 昼（欠食）+ おやつ（期間限定で あり）、M3 は 退所済みなので、なし
select is(private.record_daily_meals(pg_temp.jd(-3)), 8, '3 日前の記録: M1 の 4 件 + M2 の 4 件（退所済みの M3 は、入らない）');
select is((select count(*) from public.meal_records where meal_date = pg_temp.jd(-3) and resident_name like 'M3%'), 0::bigint, '退所済みの利用者は、記録に入らない');
select is((select count(*) from public.meal_records where meal_date = pg_temp.jd(-3) and meal in ('asa', 'hiru', 'yoru')), 6::bigint, '朝昼夕は、利用者 × 3 食');
select is((select count(*) from public.meal_records where meal_date = pg_temp.jd(-3) and meal = 'snack'), 2::bigint, 'おやつは、「あり」の人だけ（M1 は基本設定、M2 は期間限定）');

select is((select resident_name || '/' || floor || '/' || room || '/' || status || '/' || staple_cooking || '/' || staple_portion || '/' || staple_grams || '/' || side_form || '/' || soup_form
             from public.meal_records where meal_date = pg_temp.jd(-3) and meal = 'asa' and resident_name like 'M1%'),
  'M1 あり/1/105/served/軟飯/普通/155.0/普通/具あり', '提供記録: 利用者・階・部屋・状態・主食（炊き方・量・グラム）・副食・汁物（1 章で、部屋 105・155 g に変更済み）');
select is((select allergens from public.meal_records where meal_date = pg_temp.jd(-3) and meal = 'asa' and resident_name like 'M1%'), array['卵'],
  '提供記録: アレルゲンも残る');
select is((select allergy_status || '/' || allergy_note from public.meal_records where meal_date = pg_temp.jd(-3) and meal = 'asa' and resident_name like 'M1%'),
  'present/加熱すれば可', '提供記録: アレルギーの状態と補足');
select is((select status || '/' || coalesce(staple_cooking, '-') || '/' || coalesce(side_form, '-') from public.meal_records
            where meal_date = pg_temp.jd(-3) and meal = 'hiru' and resident_name like 'M2%'),
  'cancelled/-/-', '欠食は、cancelled。出していないので、食事の内容は残さない');
select is((select status || '/' || coalesce(staple_cooking, '-') from public.meal_records
            where meal_date = pg_temp.jd(-3) and meal = 'snack' and resident_name like 'M2%'),
  'served/-', 'おやつの行は、食事の内容の列が空');
select throws_ok($$insert into public.meal_records (meal_date, meal, resident_id, resident_name, status)
  values (current_date, 'brunch', gen_random_uuid(), 'x', 'served')$$, '23514', null, '食事の区分は、決まった値だけ');

-- 確定したスナップショットは、あとから、マスタ名や利用者の部屋が変わっても、変わらない。再実行しても、増えない
update public.cooking_types set name = '軟飯（改名）' where name = '軟飯';
update public.residents set room = 999 where family_name = 'M1';
select is(private.record_daily_meals(pg_temp.jd(-3)), 0, '同じ日を、もう一度記録しても、増えない');
select is((select staple_cooking || '/' || room from public.meal_records where meal_date = pg_temp.jd(-3) and meal = 'asa' and resident_name like 'M1%'),
  '軟飯/105', '【スナップショット】あとで、マスタ名・部屋が変わっても、記録は、そのまま');
update public.cooking_types set name = '軟飯' where name = '軟飯（改名）';

-- 引数なし: 最後に記録した日の翌日から、昨日まで
--   2 日前: M1 は おやつなし（期間限定が優先）→ M1 3 + M2 3 = 6 ／ 昨日: M1 4 + M2 3 = 7
select is(private.record_daily_meals(), 13, '引数なしは、最後に記録した日の翌日から、昨日までを埋める');
select is((select count(*) from public.meal_records where meal_date = pg_temp.jd(-2) and meal = 'snack'), 0::bigint,
  'おやつの期間限定（なし）が、基本設定（あり）より優先される');
select is((select count(distinct meal_date) from public.meal_records), 3::bigint, '3 日ぶんが、記録されている');
select is(private.record_daily_meals(), 0, '続けて実行しても、増えない');

-- 追いつくのは、最大 7 日（定期処理が長く止まっていても、古い日を、いまの計画で、埋めない）
delete from public.meal_records;
insert into public.meal_records (meal_date, meal, resident_id, resident_name, status)
values (pg_temp.jd(-30), 'asa', gen_random_uuid(), '古い記録', 'served');
select private.record_daily_meals();
select is((select count(distinct meal_date) from public.meal_records where resident_name not like '古い%'), 7::bigint,
  '長く止まっていても、さかのぼるのは、最大 7 日');
delete from public.meal_records;

-- ------------------------------------------------------------
-- 5. アーカイブ（3 か月を過ぎたログを移す。境界は、日本時間の日付）
-- ------------------------------------------------------------
create function pg_temp.cutoff() returns timestamptz language sql stable
as $$ select (date_trunc('day', now() at time zone 'Asia/Tokyo') - interval '3 months') at time zone 'Asia/Tokyo' $$;

delete from public.audit_logs;
insert into public.audit_logs (id, table_name, record_id, action, actor_id, created_at) values
  ('00000000-0000-0000-0000-00000000a001', 't_old',  gen_random_uuid(), 'UPDATE', '00000000-0000-0000-0000-000000000001', pg_temp.cutoff() - interval '1 second'),
  ('00000000-0000-0000-0000-00000000a002', 't_edge', gen_random_uuid(), 'UPDATE', '00000000-0000-0000-0000-000000000001', pg_temp.cutoff()),
  ('00000000-0000-0000-0000-00000000a003', 't_new',  gen_random_uuid(), 'UPDATE', '00000000-0000-0000-0000-000000000001', now());
insert into public.meal_records (id, meal_date, meal, resident_id, resident_name, status) values
  ('00000000-0000-0000-0000-00000000b001', (pg_temp.cutoff() at time zone 'Asia/Tokyo')::date - 1, 'asa', gen_random_uuid(), '古い提供記録', 'served'),
  ('00000000-0000-0000-0000-00000000b002', (pg_temp.cutoff() at time zone 'Asia/Tokyo')::date,     'asa', gen_random_uuid(), '境界の提供記録', 'served'),
  ('00000000-0000-0000-0000-00000000b003', pg_temp.jd(-1), 'asa', gen_random_uuid(), '新しい提供記録', 'served');

select is((select audit_logs_moved || '/' || meal_records_moved from private.archive_old_logs()), '1/1',
  '3 か月を過ぎた行だけが、移る（操作ログ 1 件・提供記録 1 件）');
select is((select count(*) from public.audit_logs where id = '00000000-0000-0000-0000-00000000a001'), 0::bigint, '古い操作ログは、本表から無くなる');
select is((select count(*) from public.audit_logs where id in ('00000000-0000-0000-0000-00000000a002', '00000000-0000-0000-0000-00000000a003')), 2::bigint,
  '境界の行（ちょうど 3 か月前の 0:00）と、新しい行は、本表に残る');
select is((select table_name || '/' || actor_name || '/' || (archived_at is not null)::text from public.audit_logs_archive where id = '00000000-0000-0000-0000-00000000a001'),
  't_old/オーナー太郎/true', '古い操作ログは、アーカイブに、そのまま（名前つきで）移る。移した日時も残る');
select is((select count(*) from public.meal_records where id = '00000000-0000-0000-0000-00000000b001'), 0::bigint, '古い提供記録は、本表から無くなる');
select is((select count(*) from public.meal_records where id in ('00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-00000000b003')), 2::bigint,
  '境界の日と、新しい提供記録は、本表に残る');
select is((select resident_name from public.meal_records_archive where id = '00000000-0000-0000-0000-00000000b001'), '古い提供記録', '古い提供記録は、アーカイブへ移る');
select is((select audit_logs_moved || '/' || meal_records_moved from private.archive_old_logs()), '0/0', '2 回目は、何も動かない');
select throws_ok($$select * from private.archive_old_logs(-1)$$, '22023', null, '保存期間が負の数は、断る');

-- アーカイブの閲覧: システム管理者だけ。変更・削除は、システム管理者にも、できない
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.audit_logs_archive), 1::bigint, 'システム管理者は、操作ログのアーカイブを読める');
select is((select count(*) from public.meal_records_archive), 1::bigint, 'システム管理者は、提供記録のアーカイブを読める');
select ok((select count(*) >= 1 from public.meal_records), 'システム管理者は、提供記録を読める');
select throws_ok($$update public.audit_logs set action = 'DELETE'$$, '42501', null, '操作ログは、システム管理者にも、書き換えられない');
select throws_ok($$delete from public.audit_logs$$, '42501', null, '操作ログは、システム管理者にも、消せない（アーカイブへ移すのは、定期処理だけ）');
select throws_ok($$update public.audit_logs_archive set action = 'DELETE'$$, '42501', null, 'アーカイブは、書き換えられない');
select throws_ok($$delete from public.audit_logs_archive$$, '42501', null, 'アーカイブは、消せない');
select throws_ok($$update public.meal_records set status = 'cancelled'$$, '42501', null, '提供記録は、書き換えられない');
select throws_ok($$delete from public.meal_records$$, '42501', null, '提供記録は、消せない');
select throws_ok($$insert into public.meal_records (meal_date, meal, resident_id, resident_name, status) values (current_date, 'asa', gen_random_uuid(), 'x', 'served')$$,
  '42501', null, '提供記録は、画面からは、作れない（定期処理だけ）');
select throws_ok($$delete from public.meal_records_archive$$, '42501', null, '提供記録のアーカイブは、消せない');
select throws_ok($$select private.record_daily_meals(current_date - 5)$$, '42501', null, '定期処理の関数は、システム管理者にも、呼べない');
select throws_ok($$select * from private.archive_old_logs()$$, '42501', null, 'アーカイブの関数は、システム管理者にも、呼べない');
reset role;

-- ------------------------------------------------------------
-- 6. 定期処理（pg_cron）
-- ------------------------------------------------------------
select is((select count(*) from cron.job where jobname in ('record-daily-meals', 'archive-old-logs')), 2::bigint, '定期処理が、2 つ登録されている');
select is((select schedule from cron.job where jobname = 'record-daily-meals'), '10 15 * * *', '提供記録: 毎日 JST 0:10（UTC 15:10）');
select is((select schedule from cron.job where jobname = 'archive-old-logs'), '0 18 * * *', 'アーカイブ: 毎日 JST 3:00（UTC 18:00）');

select * from finish();
rollback;
