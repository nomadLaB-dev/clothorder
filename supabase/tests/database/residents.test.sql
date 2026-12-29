-- 利用者・入所期間・基本食箋（版管理）のテスト
begin;
select no_plan();
-- 検食の行（migration が作る）は、この試験の数に入れない（検食は tasting_resident.test.sql で確かめる）
delete from public.residents where is_tasting;

-- ------------------------------------------------------------
-- 準備
-- ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner1@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test'),
  ('00000000-0000-0000-0000-000000000006', 'inactive@example.test');

insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-000000000001', 'オーナー',       'owner',    true),
  ('00000000-0000-0000-0000-000000000002', '介護施設',     'facility', true),
  ('00000000-0000-0000-0000-000000000004', '厨房',         'kitchen',  true),
  ('00000000-0000-0000-0000-000000000006', '退職者',       'owner',    false);

-- テストで使う食箋（JSON）を、マスタの ID から組み立てて、一時テーブルに置く
create temp table pj (k text primary key, j jsonb not null);
grant select on pj to authenticated;

with m as (
  select
    (select id from public.cooking_types where name = '普通')       as ct_normal,
    (select id from public.cooking_types where name = '軟飯')       as ct_soft,
    (select id from public.cooking_types where name = 'パンのみ')   as ct_bread,
    (select id from public.portion_sizes where name = '普通')       as ps_normal,
    (select id from public.portion_sizes where name = '大盛り')     as ps_large,
    (select id from public.side_forms    where name = '普通')       as sf_normal,
    (select id from public.side_forms    where name = 'ミキサー')   as sf_mixer,
    (select id from public.soup_forms    where name = '具あり')     as sp_normal,
    (select id from public.utensils      where name = 'はし')       as ut_hashi,
    (select id from public.utensils      where name = 'スプーン')   as ut_spoon,
    (select id from public.restrictions  where name = '魚禁')       as rs_fish,
    (select id from public.allergens     where name = '卵')         as al_egg,
    (select id from public.allergens     where name = '乳')         as al_milk,
    (select id from public.allergens     where name = 'えび')       as al_shrimp
)
insert into pj (k, j)
select k, j from m, lateral (values
  ('basic', jsonb_build_object(
      'staple_cooking_type_id', ct_normal, 'staple_portion_size_id', ps_normal,
      'side_form_id', sf_normal, 'soup_form_id', sp_normal, 'snack', true,
      'card_note', '全カレー「ルー」別皿',
      'utensil_ids', jsonb_build_array(ut_hashi, ut_spoon), 'restriction_ids', jsonb_build_array(rs_fish))),
  ('bread', jsonb_build_object(
      'staple_cooking_type_id', ct_bread, 'side_form_id', sf_normal, 'soup_form_id', sp_normal)),
  ('rice_without_portion', jsonb_build_object(
      'staple_cooking_type_id', ct_soft, 'side_form_id', sf_normal, 'soup_form_id', sp_normal)),
  ('bread_with_portion', jsonb_build_object(
      'staple_cooking_type_id', ct_bread, 'staple_portion_size_id', ps_normal,
      'side_form_id', sf_normal, 'soup_form_id', sp_normal)),
  ('inactive_master', jsonb_build_object(
      'staple_cooking_type_id', ct_normal, 'staple_portion_size_id', ps_normal,
      'side_form_id', sf_mixer, 'soup_form_id', sp_normal)),
  ('morning_bread', jsonb_build_object(
      'staple_cooking_type_id', ct_normal, 'staple_portion_size_id', ps_normal,
      'side_form_id', sf_normal, 'soup_form_id', sp_normal,
      'meals', jsonb_build_object('asa', jsonb_build_object('staple_cooking_type_id', ct_bread)))),
  ('lunch_larger', jsonb_build_object(
      'staple_cooking_type_id', ct_normal, 'staple_portion_size_id', ps_normal,
      'side_form_id', sf_normal, 'soup_form_id', sp_normal,
      'meals', jsonb_build_object('hiru', jsonb_build_object('staple_portion_size_id', ps_large)))),
  ('bad_override_portion_on_bread', jsonb_build_object(
      'staple_cooking_type_id', ct_bread, 'side_form_id', sf_normal, 'soup_form_id', sp_normal,
      'meals', jsonb_build_object('yoru', jsonb_build_object('staple_portion_size_id', ps_large)))),
  ('soft_large', jsonb_build_object(
      'staple_cooking_type_id', ct_soft, 'staple_portion_size_id', ps_large,
      'side_form_id', sf_normal, 'soup_form_id', sp_normal))
) as v(k, j);

-- アレルギー（人に付く情報）の JSON
create temp table aj (k text primary key, j jsonb not null);
grant select on aj to authenticated;

insert into aj (k, j)
select k, j from (
  select
    (select id from public.allergens where name = '卵')   as al_egg,
    (select id from public.allergens where name = '乳')   as al_milk,
    (select id from public.allergens where name = 'えび') as al_shrimp
) a, lateral (values
  ('none',               jsonb_build_object('status', 'none')),
  ('unconfirmed',        jsonb_build_object('status', 'unconfirmed')),
  ('present',            jsonb_build_object('status', 'present', 'allergen_ids', jsonb_build_array(al_egg, al_milk), 'note', '加熱すれば可')),
  ('present_empty',      jsonb_build_object('status', 'present')),
  ('none_with_allergen', jsonb_build_object('status', 'none', 'allergen_ids', jsonb_build_array(al_egg))),
  ('inactive',           jsonb_build_object('status', 'present', 'allergen_ids', jsonb_build_array(al_shrimp)))
) as v(k, j);

-- 無効なアレルゲン「えび」を作る
update public.allergens set is_active = false
where name = 'えび';

-- 食べられない（無効な）副食「ミキサー」を作る
update public.side_forms set is_active = false
where name = 'ミキサー';

-- ------------------------------------------------------------
-- 利用者の登録（反映処理）
--   ※ 登録は、入所の依頼 → 承認で行う。ロールごとの権限は、requests.test.sql で確認する。
--   ここでは、承認と同じ反映処理（private.admit_resident）の入力検証を、DB 管理者として確認する。
-- ------------------------------------------------------------

-- ------------------------------------------------------------
-- 利用者の登録（反映処理）: 入力の検証
-- ------------------------------------------------------------
select lives_ok($$select private.admit_resident('pgTAP 試験 太郎', 'ぴーじーたっぷ', 1, 101, date '2026-12-01', 'hiru', (select j from pj where k='basic'), (select j from aj where k='present'))$$, '介護施設は、利用者を登録できる');


select is((select count(*) from public.residency_periods rp join public.residents r on r.id = rp.resident_id
           where r.name = 'pgTAP 試験 太郎' and rp.start_date = date '2026-12-01' and rp.start_meal = 'hiru' and rp.end_date is null), 1::bigint,
  '入所期間（開始日・開始の食事・継続中）が作られる');

select is((select count(*) from public.diet_profiles dp join public.residents r on r.id = dp.resident_id
           where r.name = 'pgTAP 試験 太郎' and dp.valid_from = date '2026-12-01' and dp.valid_from_meal = 'hiru'
             and dp.card_note = '全カレー「ルー」別皿'), 1::bigint,
  '最初の基本食箋（版）が、入所日から作られる');
select is((select count(*) from public.snack_settings ss join public.residents r on r.id = ss.resident_id
           where r.name = 'pgTAP 試験 太郎' and ss.valid_from = date '2026-12-01' and ss.weekday_mask = 127), 1::bigint,
  '最初のおやつの設定（あり）が、入所日から作られる（基本食箋とは、別のデータ）');
select is((select count(*) from public.diet_profile_utensils u join public.diet_profiles dp on dp.id = u.diet_profile_id
           join public.residents r on r.id = dp.resident_id where r.name = 'pgTAP 試験 太郎'), 2::bigint, '食具が 2 つ保存される');
select is((select count(*) from public.diet_profile_restrictions x join public.diet_profiles dp on dp.id = x.diet_profile_id
           join public.residents r on r.id = dp.resident_id where r.name = 'pgTAP 試験 太郎'), 1::bigint, '制限が 1 つ保存される');
select is((select allergy_status::text from public.residents where name = 'pgTAP 試験 太郎'), 'present', 'アレルギーの確認状況が、人に付いて保存される');
select is((select count(*) from public.resident_allergens a join public.residents r on r.id = a.resident_id
           where r.name = 'pgTAP 試験 太郎'), 2::bigint, 'アレルゲンが 2 つ保存される（卵・乳）');
select is((select allergy_note from public.residents where name = 'pgTAP 試験 太郎'), '加熱すれば可', 'アレルギーの補足が保存される');

-- アレルギー情報の整合性（安全のため、厳密に）
select throws_ok($$select private.admit_resident('エラーA1', null, null, null, date '2026-12-01', 'asa',
  (select j from pj where k='basic'), '{}'::jsonb)$$, '23502', null,
  '【安全】アレルギーの確認状況が未入力だと、登録できない');
select throws_ok($$select private.admit_resident('エラーA2', null, null, null, date '2026-12-01', 'asa',
  (select j from pj where k='basic'), (select j from aj where k='present_empty'))$$, '23514', null,
  '【安全】「あり」なのに、アレルゲンがないと、登録できない');
select throws_ok($$select private.admit_resident('エラーA3', null, null, null, date '2026-12-01', 'asa',
  (select j from pj where k='basic'), (select j from aj where k='none_with_allergen'))$$, '23514', null,
  '【安全】「なし」なのに、アレルゲンがあると、登録できない');
select throws_ok($$select private.admit_resident('エラーA4', null, null, null, date '2026-12-01', 'asa',
  (select j from pj where k='basic'), (select j from aj where k='inactive'))$$, '23503', null,
  '無効になったアレルゲンは、選べない');
select lives_ok($$select private.admit_resident('未確認 四郎', null, null, '105', date '2026-12-01', 'asa',
  (select j from pj where k='basic'), (select j from aj where k='unconfirmed'))$$,
  '「未確認」も、明示的に選べば、登録できる（「なし」とは区別される）');
select is((select allergy_status::text from public.residents where name = '未確認 四郎'), 'unconfirmed',
  '「未確認」は、「なし」と区別されて保存される');
select is((select count(*) from public.residents where name like 'エラーA%'), 0::bigint,
  'アレルギーの入力で失敗したときは、利用者も作られない（ロールバック）');
select is((select count(*) from public.diet_profiles dp join public.residents r on r.id = dp.resident_id where r.name = '未確認 四郎'), 1::bigint,
  '未確認でも、基本食箋は、作られる');

-- 主食の整合性
select throws_ok($$select private.admit_resident('エラー1', null, null, null, date '2026-12-01', 'asa', (select j from pj where k='rice_without_portion'), (select j from aj where k='none'))$$,
  '23514', null, '米を使う炊き方で、量がないと登録できない');
select throws_ok($$select private.admit_resident('エラー2', null, null, null, date '2026-12-01', 'asa', (select j from pj where k='bread_with_portion'), (select j from aj where k='none'))$$,
  '23514', null, '米を使わない主食に、量を付けると登録できない');
select lives_ok($$select private.admit_resident('パン 花子', null, null, '102', date '2026-12-01', 'asa', (select j from pj where k='bread'), (select j from aj where k='none'))$$,
  '米を使わない主食（パンのみ）は、量なしで登録できる');
select throws_ok($$select private.admit_resident('エラー4', null, null, null, date '2026-12-01', 'asa', (select j from pj where k='inactive_master'), (select j from aj where k='none'))$$,
  '23503', null, '無効になったマスタを指定すると、登録できない');
select is((select count(*) from public.residents where name like 'エラー%'), 0::bigint,
  '登録に失敗したときは、利用者も作られない（ロールバック）');
select throws_ok($$select private.admit_resident('   ', null, null, null, date '2026-12-01', 'asa', (select j from pj where k='basic'), (select j from aj where k='none'))$$,
  '23514', null, '氏名が空だと登録できない');

-- 食事ごとの上書き
select lives_ok($$select private.admit_resident('朝パン 次郎', null, null, '103', date '2026-12-01', 'asa', (select j from pj where k='morning_bread'), (select j from aj where k='none'))$$,
  '朝だけパンの人（食事ごとの上書き）を登録できる');
select is((select count(*) from public.diet_profile_meals m join public.diet_profiles dp on dp.id = m.diet_profile_id
           join public.residents r on r.id = dp.resident_id where r.name = '朝パン 次郎' and m.meal = 'asa'), 1::bigint,
  '朝の上書きが 1 件保存される');
select lives_ok($$select private.admit_resident('昼大盛り 三郎', null, null, '104', date '2026-12-01', 'asa', (select j from pj where k='lunch_larger'), (select j from aj where k='none'))$$,
  '昼だけ量を変える（炊き方は共通）上書きを登録できる');
select throws_ok($$select private.admit_resident('エラー5', null, null, null, date '2026-12-01', 'asa', (select j from pj where k='bad_override_portion_on_bread'), (select j from aj where k='none'))$$,
  '23514', null, '共通がパンのみ（米なし）なのに、夕だけ量を指定すると登録できない');

-- ------------------------------------------------------------
-- 介護施設として、利用者の情報を変更する
-- ------------------------------------------------------------
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 介護施設は、氏名・部屋などを直接変更できる
select lives_ok($$update public.residents set room = 201, floor = 2 where name = 'pgTAP 試験 太郎'$$, '介護施設は、部屋を変更できる');
select is((select room from public.residents where name = 'pgTAP 試験 太郎'), 201, '部屋が変更されている');
select is((select floor from public.residents where name = 'pgTAP 試験 太郎'), 2, '階が変更されている（数値）');
select lives_ok($$update public.residents set family_name = '試験', given_name = '花子', family_furigana = 'しけん', given_furigana = 'はなこ', birth_date = date '1938-05-20' where name = 'pgTAP 試験 太郎'$$,
  '介護施設は、姓・名・ふりがな・生年月日を変更できる');
select is((select name from public.residents where birth_date = date '1938-05-20'), '試験 花子', '氏名は、姓と名から作られる');
select is((select furigana from public.residents where birth_date = date '1938-05-20'), 'しけん はなこ', 'ふりがなは、姓と名から作られる');
select throws_ok($$update public.residents set name = '直接書き換え' where birth_date = date '1938-05-20'$$, '428C9', null, '氏名（姓と名から作られる列）は、直接書き換えられない');
select throws_ok($$update public.residents set birth_date = date '2999-06-10' where birth_date = date '1938-05-20'$$, '23514', null, '未来の生年月日には、変更できない');
select throws_ok($$update public.residents set family_name = '  ' where birth_date = date '1938-05-20'$$, '23514', null, '姓を空にはできない');
update public.residents set family_name = 'pgTAP', given_name = '試験 太郎', birth_date = null where birth_date = date '1938-05-20';

-- クライアントから、直接作る・消すことはできない
select throws_ok($$insert into public.residents (family_name, given_name) values ('直接', '作る')$$, '42501', null, '利用者を、テーブルに直接追加できない');
select throws_ok($$insert into public.residency_periods (resident_id, start_date)
                    select id, date '2027-02-16' from public.residents limit 1$$, '42501', null, '入所期間を、直接追加できない');
select throws_ok($$delete from public.residents$$, '42501', null, '利用者を、削除できない');
select throws_ok($$delete from public.diet_profiles$$, '42501', null, '基本食箋を、削除できない');
select throws_ok($$insert into public.resident_allergens (resident_id, allergen_id)
  select r.id, (select id from public.allergens limit 1) from public.residents r limit 1$$, '42501', null,
  '【依頼・承認の担保】アレルゲンを、直接追加できない');
select throws_ok($$delete from public.resident_allergens$$, '42501', null, 'アレルゲンの紐付けを、直接削除できない');
select throws_ok($$update public.residents set allergy_status = 'none'$$, '42501', null,
  '【依頼・承認の担保】アレルギーの確認状況を、直接変更できない');
select throws_ok($$update public.residents set allergy_note = 'x'$$, '42501', null,
  '【依頼・承認の担保】アレルギーの補足を、直接変更できない');
select throws_ok($$update public.diet_profiles set card_note = 'x'$$, '42501', null, '基本食箋（版）は、書き換えられない');
select throws_ok($$update public.snack_settings set weekday_mask = 0$$, '42501', null, 'おやつの設定（版）は、直接書き換えられない');
select throws_ok($$insert into public.snack_exceptions (resident_id, start_date, end_date, weekday_mask) select id, date '2026-12-01', date '2026-12-02', 127 from public.residents limit 1$$, '42501', null, 'おやつの期間限定の変更は、直接追加できない');

-- 既存の利用者の基本食箋を、直接変更する関数は、存在しない（依頼・承認の流れを通す）
select throws_ok($$select public.change_diet_profile((select id from public.residents where name = 'pgTAP 試験 太郎'),
  date '2026-12-10', 'asa', (select j from pj where k='soft_large'))$$, '42883', null,
  '【依頼・承認の担保】基本食箋を直接変更する関数は、存在しない');

reset role;

-- ------------------------------------------------------------
-- 他の人の閲覧・変更
-- ------------------------------------------------------------
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.residents), 5::bigint, '厨房は、自分のワークスペースの利用者が見える');
with u as (update public.residents set family_name = '改ざん' returning 1)
select is((select count(*) from u), 0::bigint, '厨房は、利用者を変更できない（0 行）');
reset role;

select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.diet_profiles), 5::bigint, '厨房は、基本食箋が見える（調理のため）');
select is((select count(*) from public.resident_allergens), 2::bigint, '厨房も、アレルゲンが見える（発注のため）');
select is((select count(*) from public.residents where allergy_status = 'present'), 1::bigint, '厨房も、アレルギーの確認状況が見える');
select is((select count(*) from public.residents where allergy_status = 'unconfirmed'), 1::bigint, '厨房は、「未確認」の人が分かる');
with u as (update public.residents set room = 999 returning 1)
select is((select count(*) from u), 0::bigint, '厨房は、利用者を変更できない（0 行）');
reset role;

select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000006', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.residents), 0::bigint, '無効化されたユーザーには、利用者が見えない');
select is((select count(*) from public.diet_profiles), 0::bigint, '無効化されたユーザーには、基本食箋が見えない');
select is((select count(*) from public.residency_periods), 0::bigint, '無効化されたユーザーには、入所期間が見えない');
reset role;

-- ------------------------------------------------------------
-- システム管理者でも、基本食箋を直接変更できない（依頼・承認の流れだけ）
-- ------------------------------------------------------------
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

select throws_ok($$select public.change_diet_profile((select id from public.residents where name = 'pgTAP 試験 太郎'),
  date '2026-12-10', 'asa', (select j from pj where k='soft_large'))$$, '42883', null,
  '【依頼・承認の担保】システム管理者にも、直接変更する関数は使えない');
select throws_ok($$insert into public.diet_profiles (resident_id, valid_from, staple_cooking_type_id, side_form_id, soup_form_id)
  select r.id, date '2026-12-10', dp.staple_cooking_type_id, dp.side_form_id, dp.soup_form_id
  from public.residents r join public.diet_profiles dp on dp.resident_id = r.id
  where r.name = 'pgTAP 試験 太郎' limit 1$$, '42501', null,
  '【依頼・承認の担保】システム管理者でも、基本食箋を、テーブルに直接追加できない');
select throws_ok($$update public.diet_profiles set side_form_id = side_form_id$$, '42501', null,
  '【依頼・承認の担保】システム管理者でも、基本食箋を、書き換えられない');
select throws_ok($$delete from public.diet_profiles$$, '42501', null,
  '【依頼・承認の担保】システム管理者でも、基本食箋を、削除できない');
select throws_ok($$select private.insert_diet_profile(
  (select id from public.residents limit 1),
  date '2026-12-10', 'asa', (select j from pj where k='soft_large'))$$, '42501', null,
  '内部の登録関数は、クライアントから呼べない');

reset role;

-- ------------------------------------------------------------
-- 基本食箋の版管理（承認の関数が、内部の関数で新しい版を足す。ここでは、DB 管理者として直接呼ぶ）
-- ------------------------------------------------------------
select lives_ok($$select private.insert_diet_profile(
  (select id from public.residents where name = 'pgTAP 試験 太郎'),
  date '2026-12-10', 'asa', (select j from pj where k='soft_large'))$$, '新しい版を足せる');
select is((select count(*) from public.diet_profiles dp join public.residents r on r.id = dp.resident_id where r.name = 'pgTAP 試験 太郎'), 2::bigint,
  '版が 2 つになる（過去の版が残る）');
select is((select dp.staple_portion_size_id from public.diet_profiles dp join public.residents r on r.id = dp.resident_id
           where r.name = 'pgTAP 試験 太郎' and dp.valid_from = date '2026-12-01'),
  (select id from public.portion_sizes where name = '普通'),
  '過去の版は、元のまま');
select lives_ok($$select private.insert_diet_profile(
  (select id from public.residents where name = 'pgTAP 試験 太郎'),
  date '2026-12-10', 'asa', (select j from pj where k='basic'))$$,
  '同じ開始日時の版を、重ねて作れる（訂正）');
select is((select mp.staple_cooking_type_id from public.meal_plan(date '2026-12-10', date '2026-12-10') mp
           join public.residents r on r.id = mp.resident_id where r.name = 'pgTAP 試験 太郎' and mp.meal = 'asa'),
  (select (j ->> 'staple_cooking_type_id')::uuid from pj where k = 'basic'),
  '食箋の計算は、同じ開始の版のうち、後から作った版を使う');
select lives_ok($$select private.insert_diet_profile(
  (select id from public.residents where name = 'pgTAP 試験 太郎'),
  date '2026-12-10', 'hiru', (select j from pj where k='basic'))$$, '同じ日でも、食事が違えば別の版にできる');

-- ------------------------------------------------------------
-- 入所期間の重なり（DB が拒否する）
-- ------------------------------------------------------------
select throws_ok($$insert into public.residency_periods (resident_id, start_date, start_meal, end_date, end_meal)
  select id, date '2026-12-05', 'asa', date '2026-12-20', 'yoru' from public.residents where name = 'pgTAP 試験 太郎'$$,
  '23P01', null, '入所中（継続中）の期間と重なる期間は、作れない');

select lives_ok($$insert into public.residency_periods (resident_id, start_date, start_meal, end_date, end_meal)
  select id, date '2026-11-01', 'asa', date '2026-11-30', 'yoru' from public.residents where name = 'pgTAP 試験 太郎'$$,
  '過去の、重ならない期間は、作れる（再入所の履歴）');

select throws_ok($$insert into public.residency_periods (resident_id, start_date, start_meal, end_date, end_meal)
  select id, date '2026-11-30', 'yoru', date '2026-12-01', 'asa' from public.residents where name = 'pgTAP 試験 太郎'$$,
  '23P01', null, '食事の単位でも、重なりを検出する（11/30 夕は、直前の期間の最後の食事）');

-- 12/31 → 1/1 は、年をまたぐ「退所の翌日から再入所」の境界を試すために、あえて使う
select lives_ok($$update public.residency_periods set end_date = date '2026-12-31', end_meal = 'yoru'
  where resident_id = (select id from public.residents where name = 'pgTAP 試験 太郎') and end_date is null$$,
  '退所（期間を閉じる）ができる');

select lives_ok($$insert into public.residency_periods (resident_id, start_date, start_meal)
  select id, date '2027-01-01', 'asa' from public.residents where name = 'pgTAP 試験 太郎'$$,
  '退所の翌日から、再入所の期間を作れる');

select throws_ok($$insert into public.residency_periods (resident_id, start_date, start_meal, end_date, end_meal)
  select id, date '2025-02-03', 'yoru', date '2025-01-15', 'asa' from public.residents where name = 'pgTAP 試験 太郎'$$,
  null, null, '終了が開始より前の期間は、作れない');

select throws_ok($$insert into public.residency_periods (resident_id, start_date, end_date)
  select id, date '2025-06-01', date '2025-06-10' from public.residents where name = 'pgTAP 試験 太郎'$$,
  '23514', null, '終了日だけで、終了の食事がない期間は、作れない');

select * from finish();
rollback;
