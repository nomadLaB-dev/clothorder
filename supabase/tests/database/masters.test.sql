-- マスタ（炊き方・量・提供量・副食・汁物・食具・制限）のテスト
begin;
select plan(39);

-- ------------------------------------------------------------
-- 準備: 初期マスタは、migration が入れている
-- ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test');

insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-000000000002', '介護施設', 'facility'),
  ('00000000-0000-0000-0000-000000000004', '厨房',     'kitchen');

-- ------------------------------------------------------------
-- 初期マスタ
-- ------------------------------------------------------------
select is((select count(*) from public.cooking_types), 6::bigint,
  '炊き方: 4 種類 + 米を使わない 2 種類');
select is((select count(*) from public.cooking_types where not is_rice), 2::bigint,
  '米を使わない主食（洋食セット・パンのみ）が入っている');
select is((select count(*) from public.portion_sizes), 3::bigint,
  '量: 3 段階');
select is((select count(*) from public.staple_portions), 12::bigint,
  '提供量: 米を使う 4 種類 × 3 段階 = 12 通り');
select is((select count(*) from public.staple_portions sp
           join public.portion_sizes ps on ps.id = sp.portion_size_id
           where sp.grams = case ps.name when '少なめ' then 120 when '普通' then 160 else 180 end), 12::bigint,
  '提供量の初期値: 少なめ120g・普通160g・大盛り180g（4 つの炊き方で同じ）');
select is((select count(*) from public.side_forms), 5::bigint, '副食の形態: 基本 4 + 副食なし = 5 種類');
select is((select count(*) from public.soup_forms), 4::bigint, '汁物の形態: 基本 3 + 汁なし = 4 種類');
select is((select card_label from public.soup_forms where name = '具あり'), '普通',
  '汁物「具あり」は、食札に「普通」と表示する');
select is((select count(*) from public.restrictions), 2::bigint, '制限（魚禁・肉禁）');
select is((select count(*) from public.allergens where category = 'mandatory'), 9::bigint,
  'アレルゲン: 特定原材料（表示義務）9 品目が入っている');
select is((select category from public.allergens where name = 'カシューナッツ'), 'mandatory',
  'アレルゲン: 2026 年の改正で、カシューナッツは表示義務');
select is((select category from public.allergens where name = 'ピスタチオ'), 'recommended',
  'アレルゲン: 2026 年の改正で追加されたピスタチオは、表示推奨');
select is((select count(*) from public.allergens where category = 'recommended'), 20::bigint,
  'アレルゲン: 特定原材料に準ずるもの（表示推奨）20 品目が入っている');
select is((select count(*) from public.allergens where name in ('マカダミアナッツ', 'くるみ', 'ゼラチン')), 3::bigint,
  'アレルゲン: 2024 年の改正で追加されたマカダミアナッツも入っている');
select is((select count(*) from public.allergens where name = 'まつたけ'), 0::bigint,
  'アレルゲン: 2024 年の改正で削除されたまつたけは、入っていない');

-- ------------------------------------------------------------
-- 介護施設: 読める。食具・制限は書けるが、調理のマスタは書けない
-- ------------------------------------------------------------
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;

select is((select count(*) from public.cooking_types), 6::bigint, '介護施設は、マスタが読める');
select throws_ok($$insert into public.cooking_types (name, card_label) values ('新しい炊き方', '新')$$, '42501', null,
  '介護施設は、炊き方を追加できない');
with u as (update public.cooking_types set name = '改ざん' where name = '普通' returning 1)
select is((select count(*) from u), 0::bigint, '介護施設は、炊き方を変更できない（0 行）');
select throws_ok($$insert into public.side_forms (name, card_label) values ('新形態', '新')$$, '42501', null,
  '介護施設は、副食の形態を追加できない');

select lives_ok($$insert into public.utensils (name) values ('ナイフ')$$, '介護施設は、食具を追加できる');
select lives_ok($$insert into public.restrictions (name) values ('卵禁')$$, '介護施設は、制限を追加できる');
select lives_ok($$insert into public.allergens (name) values ('テスト品目')$$, '介護施設は、アレルゲンを追加できる（施設独自の品目）');
select is((select category from public.allergens where name = 'テスト品目'), 'custom', '施設が追加したアレルゲンの区分は、既定で custom');
select lives_ok($$update public.allergens set category = 'mandatory' where name = 'テスト品目'$$, '介護施設は、アレルゲンの区分を変更できる（国の改正への追随）');
select is((select category from public.allergens where name = 'テスト品目'), 'mandatory', '区分が、変更されている');
select throws_ok($$update public.allergens set category = 'unknown' where name = 'テスト品目'$$, '23514', null, '不正な区分の値は、拒否される');

reset role;

-- ------------------------------------------------------------
-- 厨房: 調理のマスタを書ける
-- ------------------------------------------------------------
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;

select lives_ok($$insert into public.utensils (name) values ('おたま')$$, '厨房も、食具を追加できる');
select lives_ok($$insert into public.cooking_types (name, card_label, color) values ('お茶漬け', '茶漬', '#AABBCC')$$,
  '厨房は、炊き方を追加できる');

select throws_ok($$update public.cooking_types set is_rice = false where name = '普通'$$, '42501', null,
  'is_rice は、作成後に変更できない');
select throws_ok($$delete from public.cooking_types where name = '普通'$$, '42501', null,
  'マスタは、削除できない（無効にする）');

select lives_ok($$update public.cooking_types set is_active = false where name = 'お茶漬け'$$, 'マスタは、無効にできる');

with u as (
  update public.staple_portions set grams = 150
  where cooking_type_id = (select id from public.cooking_types where name = '軟飯')
    and portion_size_id = (select id from public.portion_sizes where name = '普通')
  returning 1
)
select is((select count(*) from u), 1::bigint, '提供量（g）を変更できる');


select throws_ok($$update public.staple_portions set grams = 0$$, '23514', null, '提供量は、0 以下にできない');
select throws_ok($$update public.staple_portions set water_ml = 0$$, '23514', null, '水の量は、0 以下にできない');
select throws_ok($$update public.staple_portions set water_ml = 5000.1$$, '23514', null, '水の量は、5000 ml を超えられない');
select lives_ok($$update public.staple_portions set water_ml = 190 where grams = 150$$, '水の量（ml）を設定できる');
select lives_ok($$update public.staple_portions set water_ml = null$$, '水の量は、未設定（null）に戻せる');
select throws_ok($$insert into public.side_forms (name, card_label, color) values ('赤', '赤', 'red')$$, '23514', null,
  '色は、#RRGGBB の形式だけ');
select throws_ok($$insert into public.side_forms (name, card_label) values ('普通', '重複')$$, '23505', null,
  '同じ名前のマスタは作れない');

reset role;

select * from finish();
rollback;
