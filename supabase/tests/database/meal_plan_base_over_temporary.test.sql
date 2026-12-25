-- 期間限定の食箋と、基本食箋の変更の優先順位（meal_plan）
--   ・期間限定の食箋より、あとに承認された基本食箋の変更が、その食事から、優先される
--   ・期間限定の食箋を、あとから承認したときは、これまでどおり、期間限定が優先される
--   ・期間の開始より前から効く、基本食箋の変更は、期間限定を消さない
begin;
select no_plan();

create temp table m as
select
  (select id from public.cooking_types where name = '普通') as ct_normal,
  (select id from public.cooking_types where name = '粥')   as ct_porridge,
  (select id from public.cooking_types where name = '軟飯') as ct_soft,
  (select id from public.portion_sizes where name = '普通') as ps_normal,
  (select id from public.side_forms where name = '普通')    as sf_normal,
  (select id from public.soup_forms where name = '具あり')  as sp_gu;

insert into public.residents (id, family_name, given_name, allergy_status) values
  ('00000000-0000-0000-0000-00000000e001', 'T1', '基本が、あとから、期間にかかる', 'none'),
  ('00000000-0000-0000-0000-00000000e002', 'T2', '期間限定が、あとから',           'none'),
  ('00000000-0000-0000-0000-00000000e003', 'T3', '期間より前から効く変更',         'none');

insert into public.residency_periods (resident_id, start_date, start_meal) values
  ('00000000-0000-0000-0000-00000000e001', '2026-12-01', 'asa'),
  ('00000000-0000-0000-0000-00000000e002', '2026-12-01', 'asa'),
  ('00000000-0000-0000-0000-00000000e003', '2026-12-01', 'asa');

-- 補助: 基本食箋の版を足す（承認した時刻を、created_at で指定）
create function pg_temp.base(p_resident uuid, p_date date, p_meal public.meal_slot, p_cooking uuid, p_at timestamptz)
returns void language plpgsql as $$
declare v uuid;
begin
  v := private.insert_diet_profile(p_resident, p_date, p_meal,
    (select jsonb_build_object('staple_cooking_type_id', p_cooking, 'staple_portion_size_id', ps_normal, 'side_form_id', sf_normal, 'soup_form_id', sp_gu) from m));
  update public.diet_profiles set created_at = p_at where id = v;
end $$;

-- 補助: 期間限定の食箋（12/10 朝 〜 12/14 夕、普通食）を足す（承認した時刻を、created_at で指定）
create function pg_temp.temp_profile(p_resident uuid, p_at timestamptz)
returns void language plpgsql as $$
declare e uuid; v uuid;
begin
  insert into public.meal_exceptions (resident_id, kind, start_date, start_meal, end_date, end_meal, created_at)
  values (p_resident, 'diet_override', '2026-12-10', 'asa', '2026-12-14', 'yoru', p_at) returning id into e;
  v := private.insert_diet_profile(p_resident, date '2026-12-10', 'asa',
    (select jsonb_build_object('staple_cooking_type_id', ct_normal, 'staple_portion_size_id', ps_normal, 'side_form_id', sf_normal, 'soup_form_id', sp_gu) from m));
  update public.diet_profiles set exception_id = e, created_at = p_at where id = v;
end $$;

-- 食事の炊き方の名前を、1 食ぶん取る
create function pg_temp.cook(p_resident uuid, p_date date, p_meal public.meal_slot)
returns text language sql as $$
  select ct.name from public.meal_plan(p_date, p_date) p
  join public.cooking_types ct on ct.id = p.staple_cooking_type_id
  where p.resident_id = p_resident and p.meal = p_meal
$$;

-- ------------------------------------------------------------
-- T1: 基本（粥）→ 期間限定（普通、12/10〜12/14）→ あとから、基本の変更（軟飯、12/12 朝から）
-- ------------------------------------------------------------
select pg_temp.base('00000000-0000-0000-0000-00000000e001', date '2026-12-01', 'asa', (select ct_porridge from m), '2026-12-01 00:00+00');
select pg_temp.temp_profile('00000000-0000-0000-0000-00000000e001', '2026-12-02 00:00+00');
select pg_temp.base('00000000-0000-0000-0000-00000000e001', date '2026-12-12', 'asa', (select ct_soft from m), '2026-12-03 00:00+00');

select is(pg_temp.cook('00000000-0000-0000-0000-00000000e001', date '2026-12-09', 'hiru'), '粥', 'T1: 期間より前は、基本食箋');
select is(pg_temp.cook('00000000-0000-0000-0000-00000000e001', date '2026-12-11', 'hiru'), '普通', 'T1: 基本の変更が始まる前の、期間内は、期間限定のまま');
select is(pg_temp.cook('00000000-0000-0000-0000-00000000e001', date '2026-12-12', 'asa'), '軟飯', 'T1: あとに承認された基本の変更が始まる食事から、基本の変更が優先される');
select is(pg_temp.cook('00000000-0000-0000-0000-00000000e001', date '2026-12-14', 'yoru'), '軟飯', 'T1: 期間の終わりまで、基本の変更が優先される');
select is(pg_temp.cook('00000000-0000-0000-0000-00000000e001', date '2026-12-15', 'asa'), '軟飯', 'T1: 期間のあとも、基本の変更');

-- ------------------------------------------------------------
-- T2: 基本（粥）→ 基本の変更（軟飯、12/11 朝から）→ あとから、期間限定（普通、12/10〜12/14）
-- ------------------------------------------------------------
select pg_temp.base('00000000-0000-0000-0000-00000000e002', date '2026-12-01', 'asa', (select ct_porridge from m), '2026-12-01 00:00+00');
select pg_temp.base('00000000-0000-0000-0000-00000000e002', date '2026-12-11', 'asa', (select ct_soft from m), '2026-12-02 00:00+00');
select pg_temp.temp_profile('00000000-0000-0000-0000-00000000e002', '2026-12-03 00:00+00');

select is(pg_temp.cook('00000000-0000-0000-0000-00000000e002', date '2026-12-12', 'hiru'), '普通', 'T2: 期間限定を、あとから承認したなら、期間中は、期間限定が優先される');
select is(pg_temp.cook('00000000-0000-0000-0000-00000000e002', date '2026-12-15', 'asa'), '軟飯', 'T2: 期間が終われば、基本食箋に戻る');

-- ------------------------------------------------------------
-- T3: 基本（粥）→ 期間限定（普通、12/10〜12/14）→ あとから、期間より前から効く基本の変更（軟飯、12/05 朝から）
-- ------------------------------------------------------------
select pg_temp.base('00000000-0000-0000-0000-00000000e003', date '2026-12-01', 'asa', (select ct_porridge from m), '2026-12-01 00:00+00');
select pg_temp.temp_profile('00000000-0000-0000-0000-00000000e003', '2026-12-02 00:00+00');
select pg_temp.base('00000000-0000-0000-0000-00000000e003', date '2026-12-05', 'asa', (select ct_soft from m), '2026-12-03 00:00+00');

select is(pg_temp.cook('00000000-0000-0000-0000-00000000e003', date '2026-12-08', 'hiru'), '軟飯', 'T3: 期間の前は、基本の変更');
select is(pg_temp.cook('00000000-0000-0000-0000-00000000e003', date '2026-12-11', 'hiru'), '普通', 'T3: 期間より前から効く基本の変更は、期間限定を消さない');
select is(pg_temp.cook('00000000-0000-0000-0000-00000000e003', date '2026-12-15', 'asa'), '軟飯', 'T3: 期間が終われば、基本の変更');

select * from finish();
rollback;
