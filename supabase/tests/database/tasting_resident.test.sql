-- 検食は、利用者の 1 行（residents.is_tasting）として、普通の利用者と同じに数える（issue #17）
begin;
select no_plan();

create temp table d as select ((now() at time zone 'Asia/Tokyo')::date + 1) as day;

select is((select count(*) from public.residents where is_tasting), 1::bigint, 'migration が、検食の行を 1 つ作る');
select is((select name from public.residents where is_tasting), '検食', '名前は「検食」');
select hasnt_column('public', 'app_settings', 'tasting_cooking_type_id', '設定から、検食の炊き方の列は、なくなった');
select hasnt_column('public', 'app_settings', 'tasting_portion_size_id', '設定から、検食の量の列は、なくなった');

-- 配膳の計算（meal_plan）に、検食が、朝・昼・夕の 3 食、普通の行として出る
select is((select count(*) from public.meal_plan((select day from d), (select day from d))
            where resident_id = (select id from public.residents where is_tasting) and not cancelled and issue is null), 3::bigint,
  '検食は、3 食とも、欠食でも食箋不完全でもなく、配膳に出る');
select is((select ct.name from public.meal_plan((select day from d), (select day from d)) mp
            join public.cooking_types ct on ct.id = mp.staple_cooking_type_id
           where mp.resident_id = (select id from public.residents where is_tasting) and mp.meal = 'asa'), '普通',
  '検食の主食は、これまでの設定（普通）を引き継ぐ');

-- 調理数 = 提供食数（検食を含む）。+1 はしない
select is((select quantity from public.meal_counts((select day from d)) where meal = 'asa' and dimension = 'cook'),
          (select quantity from public.meal_counts((select day from d)) where meal = 'asa' and dimension = 'served'),
  '調理数 = 提供食数');
select is((select quantity from public.meal_counts((select day from d)) where meal = 'asa' and dimension = 'served'), 1::bigint,
  '利用者がいなければ、提供食数は、検食の 1 食');

-- 炊飯量に、検食が、普通の 1 食として入る
select is((select servings from public.rice_requirements((select day from d)) where meal = 'asa'), 1::bigint, '炊飯の食数: 検食の 1 食');
select is((select grams from public.rice_requirements((select day from d)) where meal = 'asa'), 160.0, '炊飯量: 検食の 160 g');

-- おやつは、検食には出ない
select is((select count(*) from public.snack_plan((select day from d), (select day from d)) where snack), 0::bigint, '検食は、おやつの対象にならない');

select * from finish();
rollback;
