-- 汁なし・副食なし、標準の欠食（毎日・曜日指定）、現場の初期マスタのテスト
begin;
select no_plan();
-- 検食の行（migration が作る）は、この試験の数に入れない（検食は tasting_resident.test.sql で確かめる）
delete from public.residents where is_tasting;


insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test');
insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-000000000002', '介護施設', 'facility'),
  ('00000000-0000-0000-0000-000000000004', '厨房',     'kitchen');
insert into public.staff (id, name) values
  ('00000000-0000-0000-0000-0000000005a1', '職員 A');

-- ---- 初期マスタ（施設固有のものは、入れない）----
select is((select count(*) from public.side_forms where is_none), 1::bigint, '副食の「なし」が、1 つある');
select is((select name from public.side_forms where is_none), '副食なし', '「副食なし」');
select is((select name from public.soup_forms where is_none), '汁なし', '「汁なし」');

create temp table m as
select
  (select id from public.cooking_types where name = '普通')       as c_normal,
  (select id from public.cooking_types where name = 'パンのみ')   as c_bread,
  (select id from public.portion_sizes where name = '普通')       as p_normal,
  (select id from public.side_forms   where name = '普通')       as s_normal,
  (select id from public.side_forms   where name = '副食なし')   as s_none,
  (select id from public.soup_forms   where name = '具あり')     as o_gu,
  (select id from public.soup_forms   where name = '汁なし')     as o_none;
grant select on m to authenticated;

-- 基本食箋（JSON）: 毎朝は提供しない、毎週火曜の昼も提供しない。汁は朝のみ（昼・夕は汁なし）
create temp table pj (k text primary key, j jsonb not null);
grant select on pj to authenticated;
insert into pj (k, j) select 'skips', jsonb_build_object(
  'staple_cooking_type_id', c_normal, 'staple_portion_size_id', p_normal, 'side_form_id', s_normal, 'soup_form_id', o_gu,
  'meals', jsonb_build_object('hiru', jsonb_build_object('soup_form_id', o_none), 'yoru', jsonb_build_object('soup_form_id', o_none)),
  'skips', jsonb_build_array(jsonb_build_object('meal', 'asa', 'weekdays', jsonb_build_array(1,2,3,4,5,6,7)),
                             jsonb_build_object('meal', 'hiru', 'weekdays', jsonb_build_array(2)))) from m;
insert into pj (k, j) select 'plain', jsonb_build_object(
  'staple_cooking_type_id', c_normal, 'staple_portion_size_id', p_normal, 'side_form_id', s_normal, 'soup_form_id', o_gu) from m;
insert into pj (k, j) select 'bread_none', jsonb_build_object(
  'staple_cooking_type_id', c_bread, 'side_form_id', s_none, 'soup_form_id', o_none) from m;

select private.admit_resident('S 標準欠食', null, null, '101', date '2026-11-01', 'asa', (select j from pj where k = 'skips'), '{"status":"none"}');
select private.admit_resident('P 通常', null, null, '102', date '2026-11-01', 'asa', (select j from pj where k = 'plain'), '{"status":"none"}');
select private.admit_resident('B パン', null, null, '103', date '2026-11-01', 'asa', (select j from pj where k = 'bread_none'), '{"status":"none"}');
create temp table r as select id, name from public.residents;
grant select on r to authenticated;

-- ---- 副食なし・汁なし（Excel の「×」）----
select is((select side_form_id from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = (select id from r where name = 'B パン') and meal = 'hiru'),
  (select s_none from m), '副食なしを、基本食箋に選べる');
select is((select soup_form_id from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = (select id from r where name = 'B パン') and meal = 'asa'),
  (select o_none from m), '汁なしを、基本食箋に選べる');
select is((select soup_form_id from public.meal_plan('2026-12-02', '2026-12-02') where resident_id = (select id from r where name = 'S 標準欠食') and meal = 'hiru'),
  (select o_none from m), '【Excel「汁は朝のみ」】食事ごとの上書きで、昼・夕だけ汁なしにできる');
select is((select soup_form_id from public.meal_plan('2026-12-02', '2026-12-02') where resident_id = (select id from r where name = 'S 標準欠食') and meal = 'asa'),
  (select o_gu from m), '汁は朝だけ、具あり');
select is((select issue from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = (select id from r where name = 'B パン') and meal = 'hiru'), null::text,
  '米を使わない主食（パンのみ）に、副食なし・汁なしを組み合わせても、食箋は完全');

-- ---- 標準の欠食（毎日・曜日指定）----
-- 2026-12-01 は火曜、12-02 は水曜
select is((select cancelled from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = (select id from r where name = 'S 標準欠食') and meal = 'asa'), true, '【毎日】朝は提供しない（火曜）');
select is((select cancelled from public.meal_plan('2026-12-02', '2026-12-02') where resident_id = (select id from r where name = 'S 標準欠食') and meal = 'asa'), true, '【毎日】朝は提供しない（水曜）');
select is((select cancelled from public.meal_plan('2026-12-06', '2026-12-06') where resident_id = (select id from r where name = 'S 標準欠食') and meal = 'asa'), true, '【毎日】朝は提供しない（日曜）');
select is((select cancelled from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = (select id from r where name = 'S 標準欠食') and meal = 'hiru'), true, '【毎週火曜】昼は提供しない（火曜）');
select is((select cancelled from public.meal_plan('2026-12-02', '2026-12-02') where resident_id = (select id from r where name = 'S 標準欠食') and meal = 'hiru'), false, '【毎週火曜】火曜以外の昼は、提供する（水曜）');
select is((select cancelled from public.meal_plan('2026-12-08', '2026-12-08') where resident_id = (select id from r where name = 'S 標準欠食') and meal = 'hiru'), true, '【毎週火曜】翌週の火曜も、提供しない');
select is((select cancelled from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = (select id from r where name = 'S 標準欠食') and meal = 'yoru'), false, '指定していない夕は、提供する');
select is((select cancelled from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = (select id from r where name = 'P 通常') and meal = 'asa'), false, '指定のない人は、影響を受けない');

-- 食数・炊飯量・調理数に、反映される（火曜: 朝は 2 人、昼は 2 人、夕は 3 人 を提供）
select is((select quantity from public.meal_counts('2026-12-01') where dimension = 'served' and meal = 'asa'), 2::bigint, '食数: 朝（標準欠食の 1 人を除く）');
select is((select quantity from public.meal_counts('2026-12-01') where dimension = 'served' and meal = 'hiru'), 2::bigint, '食数: 火曜の昼（1 人を除く）');
select is((select quantity from public.meal_counts('2026-12-02') where dimension = 'served' and meal = 'hiru'), 3::bigint, '食数: 水曜の昼（全員）');
select is((select quantity from public.meal_counts('2026-12-01') where dimension = 'cancelled' and meal = 'asa'), 1::bigint, '欠食の人数に、数える');
select is((select quantity from public.meal_counts('2026-12-01') where dimension = 'cook' and meal = 'asa'), 2::bigint, '調理数 = 提供食数');
select is((select grams from public.rice_requirements('2026-12-01') where meal = 'asa' and cooking_type_id = (select c_normal from m)), 160::numeric,
  '炊飯量: 朝は、1 人ぶん 160g（標準欠食の人の米は、含まない。パンのみの人も、含まない）');

-- 期間の欠食（依頼）との併用
select is((select count(*) from public.meal_plan('2026-12-01', '2026-12-07') where resident_id = (select id from r where name = 'S 標準欠食') and cancelled), 8::bigint,
  '1 週間: 朝 7 日 + 火曜の昼 1 回 = 8 食が欠食');

-- 版（基本食箋の変更）: 変更後の版に、提供しない食事がなければ、その食事から、提供に戻る
select private.apply_request('diet_change', (select id from r where name = 'S 標準欠食'),
  date '2026-12-10', 'asa', null, null, jsonb_build_object('profile', (select j from pj where k = 'plain')), null);
select is((select cancelled from public.meal_plan('2026-12-09', '2026-12-09') where resident_id = (select id from r where name = 'S 標準欠食') and meal = 'asa'), true, '変更前の日は、まだ提供しない');
select is((select cancelled from public.meal_plan('2026-12-10', '2026-12-10') where resident_id = (select id from r where name = 'S 標準欠食') and meal = 'asa'), false, '【版】変更後は、朝も提供する');
select is((select cancelled from public.meal_plan('2026-12-15', '2026-12-15') where resident_id = (select id from r where name = 'S 標準欠食') and meal = 'hiru'), false, '変更後は、火曜の昼も提供する');
select is((select count(*) from public.diet_profile_skips where diet_profile_id in (select id from public.diet_profiles where resident_id = (select id from r where name = 'S 標準欠食'))), 2::bigint,
  '過去の版の「提供しない食事」は、残る（履歴）');

-- ---- 入力の検証（依頼を送る前の、試し反映でも、同じ検証が働く）----
select throws_ok($$select private.insert_diet_profile((select id from r where name = 'P 通常'), date '2027-02-16', 'asa',
  (select j from pj where k = 'plain') || '{"skips":[{"meal":"midnight","weekdays":[1]}]}'::jsonb)$$, '23514', null, '食事（朝・昼・夕）以外は、指定できない');
select throws_ok($$select private.insert_diet_profile((select id from r where name = 'P 通常'), date '2027-02-16', 'asa',
  (select j from pj where k = 'plain') || '{"skips":[{"meal":"asa","weekdays":[]}]}'::jsonb)$$, '23514', null, '曜日が空では、指定できない');
select throws_ok($$select private.insert_diet_profile((select id from r where name = 'P 通常'), date '2027-02-16', 'asa',
  (select j from pj where k = 'plain') || '{"skips":[{"meal":"asa","weekdays":[8]}]}'::jsonb)$$, '23514', null, '曜日は、1〜7 だけ');
select throws_ok($$select private.insert_diet_profile((select id from r where name = 'P 通常'), date '2027-02-16', 'asa',
  (select j from pj where k = 'plain') || '{"skips":[{"meal":"asa","weekdays":[0]}]}'::jsonb)$$, '23514', null, '曜日 0 は、指定できない');
select throws_ok($$select private.insert_diet_profile((select id from r where name = 'P 通常'), date '2027-02-16', 'asa',
  (select j from pj where k = 'plain') || '{"skips":[{"meal":"asa","weekdays":[1.5]}]}'::jsonb)$$, '23514', null, '曜日が整数でないと、指定できない');
select throws_ok($$select private.insert_diet_profile((select id from r where name = 'P 通常'), date '2027-02-16', 'asa',
  (select j from pj where k = 'plain') || '{"skips":[{"meal":"asa","weekdays":["月"]}]}'::jsonb)$$, '23514', null, '曜日が数字でないと、指定できない');
select throws_ok($$select private.insert_diet_profile((select id from r where name = 'P 通常'), date '2027-02-16', 'asa',
  (select j from pj where k = 'plain') || '{"skips":[{"meal":"asa","weekdays":[1]},{"meal":"asa","weekdays":[2]}]}'::jsonb)$$, '23514', null, '同じ食事を、2 回は指定できない');
select throws_ok($$select private.insert_diet_profile((select id from r where name = 'P 通常'), date '2027-02-16', 'asa',
  (select j from pj where k = 'plain') || '{"skips":"毎朝"}'::jsonb)$$, '23514', null, '形式が配列でないと、指定できない');
select is((select count(*) from public.diet_profiles where resident_id = (select id from r where name = 'P 通常')), 1::bigint, '検証に失敗した版は、残らない');

-- ---- 権限: 提供しない食事・「なし」の印は、クライアントから書き換えられない ----
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$insert into public.diet_profile_skips (diet_profile_id, meal, weekday_mask) select id, 'yoru', 127 from public.diet_profiles limit 1$$, '42501', null, '【権限】提供しない食事を、直接追加できない');
select throws_ok($$update public.diet_profile_skips set weekday_mask = 1$$, '42501', null, '提供しない食事を、直接書き換えられない');
select throws_ok($$delete from public.diet_profile_skips$$, '42501', null, '提供しない食事を、直接消せない');
select throws_ok($$update public.soup_forms set is_none = true where name = '具あり'$$, '42501', null, '【安全】「なし」の印を、クライアントから付けられない（具ありを「なし」扱いにできない）');
select throws_ok($$update public.side_forms set is_none = false where name = '副食なし'$$, '42501', null, '「なし」の印を、クライアントから外せない');
select throws_ok($$insert into public.side_forms (name, card_label, is_none) values ('偽のなし', 'なし', true)$$, '42501', null, '「なし」の印つきの形態を、クライアントから作れない');
select is((select count(*) from public.diet_profile_skips), 2::bigint, '厨房にも、提供しない食事が見える（調理のため）');
reset role;

set local role anon;
select throws_ok($$select * from public.diet_profile_skips$$, '42501', null, '匿名は、見られない');
reset role;

select * from finish();
rollback;
