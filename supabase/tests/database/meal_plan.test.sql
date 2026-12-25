-- 食箋の計算（meal_plan / meal_counts / rice_requirements）のテスト
begin;
select no_plan();
-- 検食の行（migration が作る）は、この試験の数に入れない（検食は tasting_resident.test.sql で確かめる）
delete from public.residents where is_tasting;

-- ------------------------------------------------------------
-- 準備
-- ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test'),
  ('00000000-0000-0000-0000-000000000006', 'inactive@example.test');

insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-000000000002', '介護施設', 'facility', true),
  ('00000000-0000-0000-0000-000000000004', '厨房',     'kitchen',  true),
  ('00000000-0000-0000-0000-000000000006', '退職者',   'owner',    false);

-- マスタの ID
create temp table m as
select
  (select id from public.cooking_types where name = '普通')     as ct_normal,
  (select id from public.cooking_types where name = '軟飯')     as ct_soft,
  (select id from public.cooking_types where name = '粥')       as ct_porridge,
  (select id from public.cooking_types where name = 'パンのみ') as ct_bread,
  (select id from public.portion_sizes where name = '少なめ')   as ps_small,
  (select id from public.portion_sizes where name = '普通')     as ps_normal,
  (select id from public.portion_sizes where name = '大盛り')   as ps_large,
  (select id from public.side_forms where name = '普通')        as sf_normal,
  (select id from public.side_forms where name = 'きざみ')      as sf_kizami,
  (select id from public.side_forms where name = 'ミキサー')    as sf_mixer,
  (select id from public.soup_forms where name = '具あり')      as sp_gu,
  (select id from public.soup_forms where name = '具無し')      as sp_none;

-- 利用者 5 人（直接投入。postgres ロールなので RLS の対象外）
insert into public.residents (id, family_name, given_name, allergy_status) values
  ('00000000-0000-0000-0000-00000000f001', 'R1', '常時入所',     'none'),
  ('00000000-0000-0000-0000-00000000f002', 'R2', '昼から・朝まで', 'none'),
  ('00000000-0000-0000-0000-00000000f003', 'R3', '版と上書き',   'none'),
  ('00000000-0000-0000-0000-00000000f004', 'R4', '食箋なし',     'none'),
  ('00000000-0000-0000-0000-00000000f005', 'R5', '欠食と変更',   'none');

insert into public.residency_periods (resident_id, start_date, start_meal, end_date, end_meal) values
  ('00000000-0000-0000-0000-00000000f001', '2026-12-01', 'asa',  null, null),
  ('00000000-0000-0000-0000-00000000f002', '2026-12-02', 'hiru', '2026-12-05', 'asa'),
  ('00000000-0000-0000-0000-00000000f003', '2026-12-01', 'asa',  null, null),
  ('00000000-0000-0000-0000-00000000f004', '2026-12-01', 'asa',  null, null),
  ('00000000-0000-0000-0000-00000000f005', '2026-12-01', 'asa',  null, null);

-- 基本食箋（内部の登録関数を、DB 管理者として呼ぶ）
select private.insert_diet_profile('00000000-0000-0000-0000-00000000f001', date '2026-12-01', 'asa',
  jsonb_build_object('staple_cooking_type_id', ct_soft, 'staple_portion_size_id', ps_normal, 'side_form_id', sf_normal, 'soup_form_id', sp_gu)) from m;
select private.insert_diet_profile('00000000-0000-0000-0000-00000000f002', date '2026-12-02', 'hiru',
  jsonb_build_object('staple_cooking_type_id', ct_normal, 'staple_portion_size_id', ps_normal, 'side_form_id', sf_normal, 'soup_form_id', sp_gu)) from m;
-- R3: 版 1（朝だけパン）→ 12/10 の夕から版 2（粥・少なめ・きざみ）
select private.insert_diet_profile('00000000-0000-0000-0000-00000000f003', date '2026-12-01', 'asa',
  jsonb_build_object('staple_cooking_type_id', ct_normal, 'staple_portion_size_id', ps_normal, 'side_form_id', sf_normal, 'soup_form_id', sp_gu,
    'meals', jsonb_build_object('asa', jsonb_build_object('staple_cooking_type_id', ct_bread)))) from m;
select private.insert_diet_profile('00000000-0000-0000-0000-00000000f003', date '2026-12-10', 'yoru',
  jsonb_build_object('staple_cooking_type_id', ct_porridge, 'staple_portion_size_id', ps_small, 'side_form_id', sf_kizami, 'soup_form_id', sp_gu)) from m;
-- R4: 食箋なし
select private.insert_diet_profile('00000000-0000-0000-0000-00000000f005', date '2026-12-01', 'asa',
  jsonb_build_object('staple_cooking_type_id', ct_soft, 'staple_portion_size_id', ps_normal, 'side_form_id', sf_normal, 'soup_form_id', sp_gu)) from m;

-- R5 の欠食
insert into public.meal_exceptions (resident_id, kind, start_date, start_meal, end_date, end_meal)
values
  -- 欠食: 12/03 昼 〜 12/04 朝
  ('00000000-0000-0000-0000-00000000f005', 'cancellation', '2026-12-03', 'hiru', '2026-12-04', 'asa'),
  -- 欠食（終了未定）: 12/20 朝から、ずっと
  ('00000000-0000-0000-0000-00000000f005', 'cancellation', '2026-12-20', 'asa', null, null);

-- R5 の期間限定の変更（期間と、それに紐づく食箋）。あとから作ったものが優先されるので、作成時刻を指定する
create function pg_temp.temp_diet(
  p_start date, p_end date, p_end_meal public.meal_slot,
  p_cooking uuid, p_portion uuid, p_side uuid, p_soup uuid, p_at timestamptz
)
returns void language plpgsql as $$
declare e uuid; v uuid;
begin
  insert into public.meal_exceptions (resident_id, kind, start_date, start_meal, end_date, end_meal, created_at)
  values ('00000000-0000-0000-0000-00000000f005', 'diet_override', p_start, 'asa', p_end, p_end_meal, p_at) returning id into e;
  v := private.insert_diet_profile('00000000-0000-0000-0000-00000000f005', p_start, 'asa',
    jsonb_build_object('staple_cooking_type_id', p_cooking, 'staple_portion_size_id', p_portion, 'side_form_id', p_side, 'soup_form_id', p_soup));
  update public.diet_profiles set exception_id = e, created_at = p_at where id = v;
end $$;

select
  -- A: 12/06 朝 〜 12/08 夕、副食きざみ・汁物具無し
  pg_temp.temp_diet('2026-12-06', '2026-12-08', 'yoru', ct_soft,  ps_normal, sf_kizami, sp_none, '2026-11-30'),
  -- B（あとから作成）: 12/07 の 1 日だけ、副食ミキサー → 12/07 は B が優先（A の汁物は、重ならない）
  pg_temp.temp_diet('2026-12-07', '2026-12-07', 'yoru', ct_soft,  ps_normal, sf_mixer,  sp_gu,   '2026-12-01'),
  -- C: 12/09 朝の 1 食だけ、量を大盛りに
  pg_temp.temp_diet('2026-12-09', '2026-12-09', 'asa',  ct_soft,  ps_large,  sf_normal, sp_gu,   '2026-11-30'),
  -- D: 12/11 の 1 日、パンのみ（米を使わない）
  pg_temp.temp_diet('2026-12-11', '2026-12-11', 'yoru', ct_bread, null,      sf_normal, sp_gu,   '2026-11-30')
from m;

-- 計算結果を、1 行で確かめるための補助
create temp table k (rid uuid, nm text);
insert into k values
  ('00000000-0000-0000-0000-00000000f001', 'R1'), ('00000000-0000-0000-0000-00000000f002', 'R2'),
  ('00000000-0000-0000-0000-00000000f003', 'R3'), ('00000000-0000-0000-0000-00000000f004', 'R4'),
  ('00000000-0000-0000-0000-00000000f005', 'R5');

-- ------------------------------------------------------------
-- 初期設定
-- ------------------------------------------------------------
select is((select grams_per_go from public.app_settings), 150.0,
  '設定: 1 合 = 150 g が、初期値');

-- ------------------------------------------------------------
-- 1. 入所期間（食事の単位）
-- ------------------------------------------------------------
select is((select count(*) from public.meal_plan('2026-11-30', '2026-11-30')), 0::bigint, '入所前の日は、誰も対象にならない');
select is((select count(*) from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = '00000000-0000-0000-0000-00000000f001'), 3::bigint,
  '入所日の朝から、3 食とも対象');
select is((select count(*) from public.meal_plan('2026-12-02', '2026-12-02') where resident_id = '00000000-0000-0000-0000-00000000f002' and meal = 'asa'), 0::bigint,
  '昼から入所の人は、その日の朝は、対象外');
select is((select count(*) from public.meal_plan('2026-12-02', '2026-12-02') where resident_id = '00000000-0000-0000-0000-00000000f002' and meal in ('hiru', 'yoru')), 2::bigint,
  '昼から入所の人は、その日の昼・夕が、対象');
select is((select count(*) from public.meal_plan('2026-12-05', '2026-12-05') where resident_id = '00000000-0000-0000-0000-00000000f002' and meal = 'asa'), 1::bigint,
  '朝まで入所の人は、その日の朝が、最後の食事');
select is((select count(*) from public.meal_plan('2026-12-05', '2026-12-05') where resident_id = '00000000-0000-0000-0000-00000000f002' and meal in ('hiru', 'yoru')), 0::bigint,
  '朝まで入所の人は、その日の昼・夕が、対象外');
select is((select count(*) from public.meal_plan('2026-12-01', '2026-12-03')), (select count(*) from public.meal_plan('2026-12-01', '2026-12-01')) + (select count(*) from public.meal_plan('2026-12-02', '2026-12-02')) + (select count(*) from public.meal_plan('2026-12-03', '2026-12-03')),
  '複数日の計算は、1 日ずつの計算の合計と一致する');

-- ------------------------------------------------------------
-- 2〜3. 基本食箋（版）と、食事ごとの上書き
-- ------------------------------------------------------------
select is((select staple_cooking_type_id from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = '00000000-0000-0000-0000-00000000f003' and meal = 'asa'),
  (select ct_bread from m), '朝だけパン（食事ごとの上書き）: 朝は、パンのみ');
select is((select staple_portion_size_id from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = '00000000-0000-0000-0000-00000000f003' and meal = 'asa'),
  null::uuid, '米を使わない主食は、量が、空になる');
select is((select issue from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = '00000000-0000-0000-0000-00000000f003' and meal = 'asa'),
  null::text, 'パンのみ（量なし）は、問題として数えない');
select is((select staple_cooking_type_id from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = '00000000-0000-0000-0000-00000000f003' and meal = 'hiru'),
  (select ct_normal from m), '朝だけパン: 昼は、基本食箋のまま');
select is((select staple_cooking_type_id from public.meal_plan('2026-12-10', '2026-12-10') where resident_id = '00000000-0000-0000-0000-00000000f003' and meal = 'hiru'),
  (select ct_normal from m), '版 2 が始まる前（12/10 昼）は、版 1');
select is((select staple_cooking_type_id from public.meal_plan('2026-12-10', '2026-12-10') where resident_id = '00000000-0000-0000-0000-00000000f003' and meal = 'yoru'),
  (select ct_porridge from m), '版 2 は、開始した食事（12/10 夕）から使う');
select is((select side_form_id from public.meal_plan('2026-12-10', '2026-12-10') where resident_id = '00000000-0000-0000-0000-00000000f003' and meal = 'yoru'),
  (select sf_kizami from m), '版 2 の副食（きざみ）も、12/10 夕から');
select is((select staple_cooking_type_id from public.meal_plan('2026-12-11', '2026-12-11') where resident_id = '00000000-0000-0000-0000-00000000f003' and meal = 'asa'),
  (select ct_porridge from m), '【版ごと】食事ごとの上書きは、版 1 のもの。版 2 の朝は、パンにならない');

-- ------------------------------------------------------------
-- 食箋がない
-- ------------------------------------------------------------
select is((select issue from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = '00000000-0000-0000-0000-00000000f004' and meal = 'asa'),
  'no_profile', '基本食箋がない人は、問題（no_profile）として示す');
select is((select staple_cooking_type_id from public.meal_plan('2026-12-01', '2026-12-01') where resident_id = '00000000-0000-0000-0000-00000000f004' and meal = 'asa'),
  null::uuid, '基本食箋がない人は、食事内容が、空');

-- ------------------------------------------------------------
-- 5. 欠食
-- ------------------------------------------------------------
select is((select cancelled from public.meal_plan('2026-12-03', '2026-12-03') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'asa'), false,
  '欠食の開始前（12/03 朝）は、提供する');
select is((select count(*) from public.meal_plan('2026-12-03', '2026-12-03') where resident_id = '00000000-0000-0000-0000-00000000f005' and cancelled and meal in ('hiru', 'yoru')), 2::bigint,
  '欠食は、開始した食事（12/03 昼）から');
select is((select cancelled from public.meal_plan('2026-12-04', '2026-12-04') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'asa'), true,
  '欠食は、終了の食事（12/04 朝）まで');
select is((select cancelled from public.meal_plan('2026-12-04', '2026-12-04') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'hiru'), false,
  '欠食の終了の次の食事（12/04 昼）から、提供する');
select is((select cancelled from public.meal_plan('2026-12-19', '2026-12-19') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'yoru'), false,
  '終了未定の欠食: 開始前は、提供する');
select is((select cancelled from public.meal_plan('2026-12-20', '2026-12-20') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'asa'), true,
  '終了未定の欠食: 開始の食事から、欠食');
select is((select cancelled from public.meal_plan('2027-03-01', '2027-03-01') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'yoru'), true,
  '【旧システムの問題を解消】終了未定の欠食は、何か月先でも、続く（14 日で切れない）');

-- ------------------------------------------------------------
-- 4. 期間限定の変更
-- ------------------------------------------------------------
select is((select side_form_id from public.meal_plan('2026-12-05', '2026-12-05') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'yoru'),
  (select sf_normal from m), '期間限定の変更の開始前は、基本食箋のまま');
select is((select side_form_id from public.meal_plan('2026-12-06', '2026-12-06') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'asa'),
  (select sf_kizami from m), '期間限定の変更: 開始の食事から、副食がきざみ');
select is((select soup_form_id from public.meal_plan('2026-12-06', '2026-12-06') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'asa'),
  (select sp_none from m), '期間限定の変更: 汁物も、変わる');
select is((select side_form_id from public.meal_plan('2026-12-08', '2026-12-08') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'yoru'),
  (select sf_kizami from m), '期間限定の変更: 終了の食事（12/08 夕）まで');
select is((select side_form_id from public.meal_plan('2026-12-09', '2026-12-09') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'hiru'),
  (select sf_normal from m), '期間限定の変更が終わると、基本食箋に戻る');
select is((select side_form_id from public.meal_plan('2026-12-07', '2026-12-07') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'hiru'),
  (select sf_mixer from m), '期間限定の変更が重なったら、あとから作られた方（ミキサー）が優先');
select is((select soup_form_id from public.meal_plan('2026-12-07', '2026-12-07') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'hiru'),
  (select sp_gu from m), '重なったときは、1 件が全体として優先される（古い方の汁物変更は、効かない）');
select is((select staple_cooking_type_id from public.meal_plan('2026-12-09', '2026-12-09') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'asa'),
  (select ct_soft from m), '量を変えた期間限定の食箋: 炊き方は、軟飯');
select is((select staple_portion_size_id from public.meal_plan('2026-12-09', '2026-12-09') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'asa'),
  (select ps_large from m), '量を変えた期間限定の食箋: 量が、大盛りになる');
select is((select staple_portion_size_id from public.meal_plan('2026-12-09', '2026-12-09') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'hiru'),
  (select ps_normal from m), '期間限定の食箋は、指定した 1 食だけ');
select is((select staple_cooking_type_id from public.meal_plan('2026-12-11', '2026-12-11') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'asa'),
  (select ct_bread from m), '炊き方を、パンのみに変える期間限定の変更');
select is((select staple_portion_size_id from public.meal_plan('2026-12-11', '2026-12-11') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'asa'),
  null::uuid, 'パンのみに変えたときは、基本食箋の量を引き継がない');
select is((select issue from public.meal_plan('2026-12-11', '2026-12-11') where resident_id = '00000000-0000-0000-0000-00000000f005' and meal = 'asa'),
  null::text, 'パンのみ（量なし）は、問題として数えない');

-- 登録時の整合性（米を使う炊き方は、量が必須）
select throws_ok($$select private.insert_diet_profile('00000000-0000-0000-0000-00000000f005', date '2026-12-15', 'asa',
  jsonb_build_object('staple_cooking_type_id', ct_soft, 'side_form_id', sf_normal, 'soup_form_id', sp_gu)) from m$$,
  '23514', null, '米を使う炊き方は、量がないと、登録できない');
-- 食箋が紐づかない期間限定の変更は、トランザクションの終わりに、断られる（ここでは、すぐ検査する）
set constraints meal_exceptions_has_content immediate;
select throws_ok($$insert into public.meal_exceptions (resident_id, kind, start_date, end_date, end_meal)
  values ('00000000-0000-0000-0000-00000000f005', 'diet_override', date '2026-12-15', date '2026-12-15', 'yoru')$$,
  '23514', null, '期間限定の変更は、食箋がないと、登録できない');
set constraints meal_exceptions_has_content deferred;
select throws_ok($$insert into public.meal_exceptions (resident_id, kind, start_date, end_date, end_meal)
  values ('00000000-0000-0000-0000-00000000f005', 'cancellation', date '2026-12-20', date '2026-12-19', 'yoru')$$,
  null, null, '終了が開始より前の期間は、登録できない');

-- ------------------------------------------------------------
-- 食数の集計（2026-12-01）: 朝の対象は R1・R3・R4・R5（R2 は 12/02 の昼から）
-- ------------------------------------------------------------
select is((select quantity from public.meal_counts('2026-12-01') where meal = 'asa' and dimension = 'served'), 4::bigint, '提供食数（朝）');
select is((select quantity from public.meal_counts('2026-12-01') where meal = 'asa' and dimension = 'cook'), 4::bigint, '調理数 = 提供食数');
select is((select quantity from public.meal_counts('2026-12-01') where meal = 'asa' and dimension = 'cancelled'), 0::bigint, '欠食（朝、12/01）は、0');
select is((select quantity from public.meal_counts('2026-12-01') where meal = 'asa' and dimension = 'staple' and key_id = (select ct_soft from m) and key2_id = (select ps_normal from m)), 2::bigint,
  '主食（軟飯・普通）: R1 と R5');
select is((select quantity from public.meal_counts('2026-12-01') where meal = 'asa' and dimension = 'staple' and key_id = (select ct_bread from m)), 1::bigint,
  '主食（パンのみ）: R3 の朝');
select is((select quantity from public.meal_counts('2026-12-01') where meal = 'asa' and dimension = 'side' and key_id = (select sf_normal from m)), 3::bigint, '副食（普通）: 食箋がない R4 は、数えない');
select is((select quantity from public.meal_counts('2026-12-01') where meal = 'asa' and dimension = 'soup' and key_id = (select sp_gu from m)), 3::bigint, '汁物（具あり）: 食箋がない R4 は、数えない');
select is((select quantity from public.meal_counts('2026-12-01') where meal = 'asa' and dimension = 'issue'), 1::bigint, '食箋が不完全な人（R4）が、1 人として示される');
select is((select count(*) from public.meal_counts('2026-12-01') where dimension = 'snack'), 0::bigint, 'おやつありの人がいなければ、おやつの行は、出ない');

-- 欠食の日（12/03 昼: R5 が欠食）
select is((select quantity from public.meal_counts('2026-12-03') where meal = 'hiru' and dimension = 'cancelled'), 1::bigint, '欠食の人数（12/03 昼）');
select is((select quantity from public.meal_counts('2026-12-03') where meal = 'asa' and dimension = 'served') - (select quantity from public.meal_counts('2026-12-03') where meal = 'hiru' and dimension = 'served'),
  (select count(*) from public.meal_plan('2026-12-03', '2026-12-03') where meal = 'asa') - (select count(*) from public.meal_plan('2026-12-03', '2026-12-03') where meal = 'hiru') + 1,
  '12/03 は、朝より昼の提供食数が、R5 の欠食の分だけ少ない');

-- ------------------------------------------------------------
-- 炊飯量（2026-12-01）
-- ------------------------------------------------------------
-- 朝: 軟飯・普通 2 食（R1・R5）= 320 g。パン（R3）は、米を使わない。
select is((select grams from public.rice_requirements('2026-12-01') where meal = 'asa' and cooking_type_id = (select ct_soft from m)), 320.0,
  '炊飯量（朝・軟飯）: 160 g × 2 食');
select is((select servings from public.rice_requirements('2026-12-01') where meal = 'asa' and cooking_type_id = (select ct_soft from m)), 2::bigint,
  '炊飯の食数（朝・軟飯）');
select is((select count(*) from public.rice_requirements('2026-12-01') where meal = 'asa' and cooking_type_id = (select ct_normal from m)), 0::bigint,
  '普通の炊き方を食べる人がいなければ、その炊き方の行は出ない');
select is((select count(*) from public.rice_requirements('2026-12-01') where meal = 'asa' and cooking_type_id = (select ct_bread from m)), 0::bigint,
  '米を使わない主食（パンのみ）は、炊飯量に出ない');
-- 昼: 軟飯 2 食 = 320 g。普通 1 食（R3）= 160 g
select is((select grams from public.rice_requirements('2026-12-01') where meal = 'hiru' and cooking_type_id = (select ct_normal from m)), 160.0,
  '炊飯量（昼・普通）: 160 g × 1 食');
select is((select count(*) from public.rice_requirements('2026-11-30')), 0::bigint, '誰も食べない日は、炊飯量の行が出ない');

-- 水の量（Issue #5）: 初期値は未設定。未設定のうちは、合計を出さない（null）
select is((select water_ml from public.rice_requirements('2026-12-01') where meal = 'asa' and cooking_type_id = (select ct_soft from m)), null::numeric,
  '水の量が未設定なら、水の合計は null（足りない数を、出さない）');

-- 普通・普通 = 190 ml、軟飯・普通 = 200 ml（1 食あたり）を設定
update public.staple_portions set water_ml = 190
  where cooking_type_id = (select ct_normal from m) and portion_size_id = (select ps_normal from m);
update public.staple_portions set water_ml = 200
  where cooking_type_id = (select ct_soft from m) and portion_size_id = (select ps_normal from m);

select is((select water_ml from public.rice_requirements('2026-12-01') where meal = 'asa' and cooking_type_id = (select ct_soft from m)), 400.0,
  '水の合計（朝・軟飯）: 200 ml × 2 食');
select is((select water_ml from public.rice_requirements('2026-12-01') where meal = 'hiru' and cooking_type_id = (select ct_normal from m)), 190.0,
  '水の合計（昼・普通）: 190 ml × 1 食');

-- 1 行でも未設定なら、合計は null に戻る
update public.staple_portions set water_ml = null
  where cooking_type_id = (select ct_normal from m) and portion_size_id = (select ps_normal from m);
select is((select water_ml from public.rice_requirements('2026-12-01') where meal = 'hiru' and cooking_type_id = (select ct_normal from m)), null::numeric,
  '1 食でも水が未設定なら、水の合計は null');
select is((select water_ml from public.rice_requirements('2026-12-01') where meal = 'asa' and cooking_type_id = (select ct_soft from m)), 400.0,
  '他の炊き方の水の合計は、影響を受けない');

-- ------------------------------------------------------------
-- 権限・ワークスペースの分離
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.meal_plan('2026-12-01', '2026-12-01')), 12::bigint, '厨房は、食箋の計算を、呼び出せる（4 人 × 3 食）');
select throws_ok($$insert into public.meal_exceptions (resident_id, kind, start_date, end_date, end_meal)
  select id, 'cancellation', date '2026-12-15', date '2026-12-15', 'yoru' from public.residents limit 1$$, '42501', null,
  '【依頼・承認の担保】厨房でも、欠食・期間限定の変更を、直接追加できない');
select throws_ok($$update public.meal_exceptions set end_date = null$$, '42501', null, '欠食・期間限定の変更を、直接書き換えられない');
select throws_ok($$delete from public.meal_exceptions$$, '42501', null, '欠食・期間限定の変更を、直接削除できない');
select lives_ok($$update public.app_settings set grams_per_go = 160$$, '厨房は、合の換算を、変更できる');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
with u as (update public.app_settings set grams_per_go = 100 returning 1)
select is((select count(*) from u), 0::bigint, '介護施設は、設定を変更できない（0 行）');
select is((select count(*) from public.meal_plan('2026-12-01', '2026-12-01')), 12::bigint, '介護施設も、食箋の計算を、見られる（閲覧）');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000006', 'role', 'authenticated')::text, true);
set local role authenticated;
with u as (update public.app_settings set grams_per_go = 155 returning 1)
select is((select count(*) from u), 0::bigint, '無効化されたユーザーは、設定を変更できない（0 行）');
select is((select count(*) from public.meal_plan('2026-12-01', '2026-12-20')), 0::bigint, '無効化されたユーザーには、食箋の計算が出ない');
select is((select count(*) from public.meal_counts('2026-12-01')), 0::bigint, '無効化されたユーザーには、食数が出ない');
select is((select count(*) from public.rice_requirements('2026-12-01')), 0::bigint, '無効化されたユーザーには、炊飯量が出ない');
reset role;

set local role anon;
select throws_ok($$select * from public.meal_plan('2026-12-01', '2026-12-01')$$, '42501', null, '匿名は、食箋の計算を、呼び出せない');
reset role;

select * from finish();
rollback;
