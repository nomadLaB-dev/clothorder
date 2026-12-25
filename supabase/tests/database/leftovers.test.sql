-- 余り（お残し）の記録のテスト
begin;
select no_plan();

-- ------------------------------------------------------------
-- 準備
-- ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner1@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test'),
  ('00000000-0000-0000-0000-000000000006', 'inactive@example.test');

insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-000000000001', 'オーナー',   'owner',    true),
  ('00000000-0000-0000-0000-000000000002', '介護施設',   'facility', true),
  ('00000000-0000-0000-0000-000000000004', '厨房',       'kitchen',  true),
  ('00000000-0000-0000-0000-000000000006', '退職者',     'kitchen',  false);

-- 無効にしたアレルゲンは、選べない
update public.allergens set is_active = false where name = 'ごま';

create temp table aj (k text primary key, j jsonb not null);
create temp table lj (k text primary key, j jsonb not null);
grant select on aj, lj to authenticated;

with m as (
  select
    (select id from public.allergens where name = '卵')   as egg,
    (select id from public.allergens where name = '乳')   as milk,
    (select id from public.allergens where name = 'えび') as shrimp,
    (select id from public.allergens where name = 'かに') as crab,
    (select id from public.allergens where name = 'ごま') as sesame
)
insert into lj (k, j)
select k, j from m, lateral (values
  ('none',          jsonb_build_object('status', 'none')),
  ('unconfirmed',   jsonb_build_object('status', 'unconfirmed')),
  ('shrimp_crab',   jsonb_build_object('status', 'present', 'allergen_ids', jsonb_build_array(shrimp, crab))),
  ('egg',           jsonb_build_object('status', 'present', 'allergen_ids', jsonb_build_array(egg))),
  ('present_empty', jsonb_build_object('status', 'present')),
  ('none_with',     jsonb_build_object('status', 'none', 'allergen_ids', jsonb_build_array(egg))),
  ('inactive',      jsonb_build_object('status', 'present', 'allergen_ids', jsonb_build_array(sesame)))
) as v(k, j);

-- 食箋（全員、普通）
create temp table pj as
select jsonb_build_object(
  'staple_cooking_type_id', (select id from public.cooking_types where name = '普通'),
  'staple_portion_size_id', (select id from public.portion_sizes where name = '普通'),
  'side_form_id', (select id from public.side_forms where name = '普通'),
  'soup_form_id', (select id from public.soup_forms where name = '具あり')) as j;

-- 利用者: A（なし）、B（卵）、C（えび）、D（未確認）、E（退所済み）
select private.admit_resident('A なし', null, null, '101', date '2020-06-10', 'asa',
  (select j from pj), jsonb_build_object('status', 'none'));
select private.admit_resident('B 卵', null, null, '102', date '2020-06-10', 'asa',
  (select j from pj), (select j from lj where k = 'egg'));
select private.admit_resident('C えび', null, null, '103', date '2020-06-10', 'asa',
  (select j from pj), jsonb_build_object('status', 'present', 'allergen_ids', jsonb_build_array(
    (select id from public.allergens where name = 'えび'))));
select private.admit_resident('D 未確認', null, null, '104', date '2020-06-10', 'asa',
  (select j from pj), jsonb_build_object('status', 'unconfirmed'));
select private.admit_resident('E 退所済み', null, null, '105', date '2020-06-10', 'asa',
  (select j from pj), jsonb_build_object('status', 'none'));
update public.residency_periods set end_date = date '2021-06-10', end_meal = 'yoru'
where resident_id = (select id from public.residents where name = 'E 退所済み');

update public.allergens set is_active = false
where name = 'くるみ';

create temp table r as select id, name from public.residents;
grant select on r to authenticated;

-- ------------------------------------------------------------
-- 登録: 権限
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.register_leftover('介護施設が登録', 1, date '2099-06-10', (select j from lj where k = 'none'))$$, '42501', null, '【権限】介護施設は、余りを登録できない');
select throws_ok($$select public.use_leftover(gen_random_uuid(), (select id from r limit 1))$$, '42501', null, '介護施設は、余りを使えない');
select throws_ok($$select public.discard_leftover(gen_random_uuid())$$, '42501', null, '介護施設は、余りを廃棄できない');
select throws_ok($$select public.update_leftover(gen_random_uuid(), 'x', 1, date '2099-06-10', (select j from lj where k = 'none'))$$, '42501', null, '介護施設は、余りを変更できない');
reset role;

-- ------------------------------------------------------------
-- 登録（厨房）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;

select lives_ok($$select public.register_leftover('ハンバーグ（えび・かにを含む）', 5, date '2099-06-19', (select j from lj where k = 'shrimp_crab'), 'vendor_allergen', '業者の食事に入っていた')$$,
  '厨房は、余りを登録できる');
select is((select count(*) from public.leftovers where name like 'ハンバーグ%'), 1::bigint, '余りが登録される');
select is((select quantity from public.leftovers where name like 'ハンバーグ%'), 5, '残りの数量');
select is((select initial_quantity from public.leftovers where name like 'ハンバーグ%'), 5, '最初の数量が、残る');
select is((select status::text from public.leftovers where name like 'ハンバーグ%'), 'active', '登録した余りは、使える状態');
select is((select allergy_status::text from public.leftovers where name like 'ハンバーグ%'), 'present', 'アレルギーの確認状況が、保存される');
select is((select count(*) from public.leftover_allergens a join public.leftovers l on l.id = a.leftover_id where l.name like 'ハンバーグ%'), 2::bigint, 'アレルゲンが 2 つ（えび・かに）保存される');
select is((select reason::text from public.leftovers where name like 'ハンバーグ%'), 'vendor_allergen', '理由が保存される');
select is((select created_by from public.leftovers where name like 'ハンバーグ%'), '00000000-0000-0000-0000-000000000004'::uuid, '登録した人（個人アカウント）が残る');

select lives_ok($$select public.register_leftover('白がゆ', 3, date '2099-07-11', (select j from lj where k = 'none'))$$, 'アレルゲンなし（明示）で、登録できる');
select lives_ok($$select public.register_leftover('成分不明のパウチ', 2, date '2099-08-08', (select j from lj where k = 'unconfirmed'))$$, '「未確認」も、明示すれば、登録できる');
select lives_ok($$select public.register_leftover('卵入りスープ', 1, date '2099-06-14', (select j from lj where k = 'egg'))$$, '卵入りの余り');

-- 入力の検証（安全のため、厳密に）
select throws_ok($$select public.register_leftover('エラー1', 1, date '2099-06-10', '{}'::jsonb)$$, '23502', null, '【安全】アレルギーの確認状況がないと、登録できない');
select throws_ok($$select public.register_leftover('エラー2', 1, date '2099-06-10', (select j from lj where k = 'present_empty'))$$, '23514', null, '【安全】「あり」でアレルゲンがないと、登録できない');
select throws_ok($$select public.register_leftover('エラー3', 1, date '2099-06-10', (select j from lj where k = 'none_with'))$$, '23514', null, '【安全】「なし」なのにアレルゲンがあると、登録できない');
select throws_ok($$select public.register_leftover('エラー4', 1, date '2099-06-10', (select j from lj where k = 'inactive'))$$, '23503', null, '無効なアレルゲンは、選べない');
select throws_ok($$select public.register_leftover('   ', 1, date '2099-06-10', (select j from lj where k = 'none'))$$, '23514', null, '商品名が空だと、登録できない');
select throws_ok($$select public.register_leftover('エラー5', 0, date '2099-06-10', (select j from lj where k = 'none'))$$, '23514', null, '数量が 0 だと、登録できない');
select throws_ok($$select public.register_leftover('エラー6', 1, null, (select j from lj where k = 'none'))$$, '23502', null, '賞味期限がないと、登録できない');
select is((select count(*) from public.leftovers where name like 'エラー%'), 0::bigint, '失敗した登録では、何も作られない');

-- 直接の書き込みは、誰にもできない（関数だけ）
select throws_ok($$insert into public.leftovers (name, quantity, initial_quantity, expires_on, allergy_status) values ('直接', 1, 1, date '2099-06-10', 'none')$$, '42501', null, '余りを、テーブルに直接追加できない');
select throws_ok($$update public.leftovers set allergy_status = 'none'$$, '42501', null, '【安全】余りのアレルギー情報を、直接書き換えられない');
select throws_ok($$update public.leftovers set quantity = 99$$, '42501', null, '数量を、直接書き換えられない');
select throws_ok($$delete from public.leftovers$$, '42501', null, '余りを、直接削除できない');
select throws_ok($$insert into public.leftover_allergens (leftover_id, allergen_id) select id, (select id from public.allergens limit 1) from public.leftovers limit 1$$, '42501', null, 'アレルゲンを、直接追加できない');
select throws_ok($$insert into public.leftover_uses (leftover_id, resident_id, quantity) select (select id from public.leftovers limit 1), id, 1 from r limit 1$$, '42501', null, '使った記録を、直接追加できない');
select throws_ok($$delete from public.leftover_uses$$, '42501', null, '使った記録を、直接削除できない');
reset role;

-- ------------------------------------------------------------
-- 食べられる人（アレルゲンだけで判断）
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;

-- ハンバーグ（えび・かに）
select is((select eligibility from public.leftover_candidates((select id from public.leftovers where name like 'ハンバーグ%')) where resident_id = (select id from r where name = 'A なし')), 'ok', 'アレルギーなしの人は、食べられる');
select is((select eligibility from public.leftover_candidates((select id from public.leftovers where name like 'ハンバーグ%')) where resident_id = (select id from r where name = 'B 卵')), 'ok', '卵アレルギーの人は、えび・かにの余りを、食べられる（アレルゲンが重ならない）');
select is((select eligibility from public.leftover_candidates((select id from public.leftovers where name like 'ハンバーグ%')) where resident_id = (select id from r where name = 'C えび')), 'allergen', '【安全】えびアレルギーの人は、食べられない');
select is((select eligibility from public.leftover_candidates((select id from public.leftovers where name like 'ハンバーグ%')) where resident_id = (select id from r where name = 'D 未確認')), 'resident_unconfirmed', '【安全】アレルギー未確認の人は、別枠（確認が必要）');
select is((select count(*) from public.leftover_candidates((select id from public.leftovers where name like 'ハンバーグ%')) where resident_id = (select id from r where name = 'E 退所済み')), 0::bigint, '退所済みの人は、候補に出ない');
select is((select count(*) from public.leftover_candidates((select id from public.leftovers where name like 'ハンバーグ%'))), 4::bigint, '候補は、入所中の 4 人');

-- 白がゆ（アレルゲンなし）
select is((select eligibility from public.leftover_candidates((select id from public.leftovers where name = '白がゆ')) where resident_id = (select id from r where name = 'C えび')), 'ok', 'アレルゲンなしの余りは、えびアレルギーの人も、食べられる');
select is((select eligibility from public.leftover_candidates((select id from public.leftovers where name = '白がゆ')) where resident_id = (select id from r where name = 'D 未確認')), 'resident_unconfirmed', 'アレルゲンなしの余りでも、アレルギー未確認の人は、別枠');

-- 成分不明（未確認）
select is((select count(*) from public.leftover_candidates((select id from public.leftovers where name = '成分不明のパウチ')) where eligibility = 'leftover_unconfirmed'), 4::bigint,
  '【安全】アレルゲンが未確認の余りは、誰にも出せない（全員が「余りが未確認」）');
select is((select count(*) from public.leftover_candidates((select id from public.leftovers where name = '成分不明のパウチ')) where eligibility = 'ok'), 0::bigint, '未確認の余りは、安全な人が、0 人');

-- 卵入りスープ
select is((select eligibility from public.leftover_candidates((select id from public.leftovers where name = '卵入りスープ')) where resident_id = (select id from r where name = 'B 卵')), 'allergen', '卵アレルギーの人は、卵入りを、食べられない');
select is((select eligibility from public.leftover_candidates((select id from public.leftovers where name = '卵入りスープ')) where resident_id = (select id from r where name = 'C えび')), 'ok', 'えびアレルギーの人は、卵入りを、食べられる');
reset role;

-- ------------------------------------------------------------
-- 使う
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;

select throws_ok($$select public.use_leftover((select id from public.leftovers where name like 'ハンバーグ%'), (select id from r where name = 'C えび'))$$, '23514', null,
  '【安全】アレルギーのある人には、使えない');
select throws_ok($$select public.use_leftover((select id from public.leftovers where name like 'ハンバーグ%'), (select id from r where name = 'D 未確認'))$$, '23514', null,
  '【安全】アレルギー未確認の人には、使えない');
select throws_ok($$select public.use_leftover((select id from public.leftovers where name like 'ハンバーグ%'), (select id from r where name = 'E 退所済み'))$$, '23514', null,
  '退所済みの人には、使えない');
select throws_ok($$select public.use_leftover((select id from public.leftovers where name = '成分不明のパウチ'), (select id from r where name = 'A なし'))$$, '23514', null,
  '【安全】アレルゲンが未確認の余りは、誰にも使えない');
select is((select quantity from public.leftovers where name like 'ハンバーグ%'), 5, '使えなかったときは、数量が減らない');
select is((select count(*) from public.leftover_uses), 0::bigint, '使えなかったときは、記録も残らない');
select throws_ok($$select public.use_leftover((select id from public.leftovers where name like 'ハンバーグ%'), (select id from r where name = 'A なし'), 99)$$, '23514', null, '残りより多くは、使えない');
select throws_ok($$select public.use_leftover((select id from public.leftovers where name like 'ハンバーグ%'), (select id from r where name = 'A なし'), 0)$$, '23514', null, '0 食は、使えない');
select throws_ok($$select public.use_leftover(gen_random_uuid(), (select id from r where name = 'A なし'))$$, 'P0002', null, '存在しない余りは、使えない');

select lives_ok($$select public.use_leftover((select id from public.leftovers where name like 'ハンバーグ%'), (select id from r where name = 'B 卵'), 2, '昼食の代わり')$$, '厨房は、食べられる人に、余りを使える');
select is((select quantity from public.leftovers where name like 'ハンバーグ%'), 3, '数量が減る（5 → 3）');
select is((select count(*) from public.leftover_uses u join public.leftovers l on l.id = u.leftover_id where l.name like 'ハンバーグ%' and u.quantity = 2 and u.note = '昼食の代わり'), 1::bigint, '使った記録（何食・メモ）が残る');
select is((select resident_id from public.leftover_uses), (select id from r where name = 'B 卵'), '使った記録に、誰に使ったかが残る');
select is((select recorded_by from public.leftover_uses), '00000000-0000-0000-0000-000000000004'::uuid, '使った記録に、記録した人が残る');
select ok((select used_at is not null from public.leftover_uses), '使った記録に、いつ使ったかが残る');
select is((select status::text from public.leftovers where name like 'ハンバーグ%'), 'active', '残りがあるうちは、使える状態のまま');

select lives_ok($$select public.use_leftover((select id from public.leftovers where name like 'ハンバーグ%'), (select id from r where name = 'A なし'), 3)$$, '残りを、すべて使える');
select is((select quantity from public.leftovers where name like 'ハンバーグ%'), 0, '残りは 0');
select is((select status::text from public.leftovers where name like 'ハンバーグ%'), 'used_up', '0 になったら、使い切りとして終了する');
select ok((select closed_at is not null and closed_by = '00000000-0000-0000-0000-000000000004'::uuid from public.leftovers where name like 'ハンバーグ%'), '終了の日時と、誰が終了したかが残る');
select throws_ok($$select public.use_leftover((select id from public.leftovers where name like 'ハンバーグ%'), (select id from r where name = 'A なし'))$$, '23514', null, '使い切った余りは、使えない');
select is((select count(*) from public.leftover_uses where leftover_id = (select id from public.leftovers where name like 'ハンバーグ%')), 2::bigint, '終了しても、使った記録（履歴）は残る');
reset role;

-- ------------------------------------------------------------
-- 変更
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.update_leftover((select id from public.leftovers where name = '卵入りスープ'), '卵・乳入りスープ', 2, date '2099-06-29',
  jsonb_build_object('status', 'present', 'allergen_ids', jsonb_build_array(
    (select id from public.allergens where name = '卵'),
    (select id from public.allergens where name = '乳'))), 'other', '表示を確認した')$$, '厨房は、余りを変更できる');
select is((select name from public.leftovers where name like '%スープ'), '卵・乳入りスープ', '名前が変わる');
select is((select count(*) from public.leftover_allergens a join public.leftovers l on l.id = a.leftover_id where l.name like '%スープ'), 2::bigint, 'アレルゲンが、置き換わる');
select is((select eligibility from public.leftover_candidates((select id from public.leftovers where name like '%スープ')) where resident_id = (select id from r where name = 'B 卵')), 'allergen', '変更後のアレルゲンで、食べられる人が、再計算される');
select throws_ok($$select public.update_leftover((select id from public.leftovers where name like 'ハンバーグ%'), 'x', 1, date '2099-06-10', (select j from lj where k = 'none'))$$, 'P0002', null, '使い切った余りは、変更できない');
select throws_ok($$select public.update_leftover((select id from public.leftovers where name like '%スープ'), 'x', 1, date '2099-06-10', (select j from lj where k = 'present_empty'))$$, '23514', null, '【安全】変更でも、「あり」でアレルゲンがないと、エラー');
select is((select name from public.leftovers where name like '%スープ'), '卵・乳入りスープ', '変更に失敗したときは、何も変わらない');
reset role;

-- ------------------------------------------------------------
-- 廃棄
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.discard_leftover((select id from public.leftovers where name = '成分不明のパウチ'), '賞味期限切れ')$$, '厨房は、余りを廃棄できる');
select is((select status::text from public.leftovers where name = '成分不明のパウチ'), 'discarded', '廃棄済みになる');
select is((select close_note from public.leftovers where name = '成分不明のパウチ'), '賞味期限切れ', '廃棄の理由が残る');
select ok((select closed_at is not null and closed_by = '00000000-0000-0000-0000-000000000004'::uuid from public.leftovers where name = '成分不明のパウチ'), '廃棄した日時と、廃棄した人が残る');
select is((select quantity from public.leftovers where name = '成分不明のパウチ'), 2, '廃棄した数量が、残る');
select throws_ok($$select public.discard_leftover((select id from public.leftovers where name = '成分不明のパウチ'))$$, 'P0002', null, '廃棄済みの余りは、もう一度、廃棄できない');
select throws_ok($$select public.use_leftover((select id from public.leftovers where name = '成分不明のパウチ'), (select id from r where name = 'A なし'))$$, '23514', null, '廃棄済みの余りは、使えない');
select throws_ok($$select public.discard_leftover((select id from public.leftovers where name like 'ハンバーグ%'))$$, 'P0002', null, '使い切った余りは、廃棄できない');
reset role;

-- ------------------------------------------------------------
-- 閲覧と、ワークスペースの分離
-- ------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.leftovers), 4::bigint, '介護施設も、余りを閲覧できる');
select is((select count(*) from public.leftover_uses), 2::bigint, '介護施設も、使った記録を閲覧できる');
select is((select count(*) from public.leftover_candidates((select id from public.leftovers where name = '白がゆ'))), 4::bigint, '介護施設も、食べられる人を確認できる');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000006', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.leftovers), 0::bigint, '無効化されたユーザーには、余りが見えない');
select is((select count(*) from public.leftover_uses), 0::bigint, '無効化されたユーザーには、使った記録が見えない');
select throws_ok($$select public.discard_leftover(gen_random_uuid())$$, '42501', null, '無効化されたユーザーは、余りを廃棄できない');
reset role;

set local role anon;
select throws_ok($$select * from public.leftover_candidates(gen_random_uuid())$$, '42501', null, '匿名は、食べられる人を、見られない');
reset role;

select * from finish();
rollback;
