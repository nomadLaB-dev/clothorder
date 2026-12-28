-- 職員マスタ（介護施設の職員）のテスト
begin;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test'),
  ('00000000-0000-0000-0000-000000000006', 'inactive@example.test');

insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-000000000002', '介護施設', 'facility', true),
  ('00000000-0000-0000-0000-000000000004', '厨房',     'kitchen',  true),
  ('00000000-0000-0000-0000-000000000006', '退職者',   'facility', false);

insert into public.staff (id, name) values
  ('00000000-0000-0000-0000-0000000005b1', '先に登録済みの職員');

-- 介護施設: 追加・変更できる
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$insert into public.staff (name) values ('看護師 A')$$, '介護施設は、職員を追加できる');
select throws_ok($$insert into public.staff (name) values ('看護師 A')$$, '23505', null, '同じ名前の職員は、追加できない');
select throws_ok($$insert into public.staff (name) values ('   ')$$, '23514', null, '名前が空の職員は、追加できない');
select lives_ok($$update public.staff set is_active = false where name = '看護師 A'$$, '介護施設は、職員を無効にできる（退職など）');
select is((select is_active from public.staff where name = '看護師 A'), false, '無効になっている');
select throws_ok($$delete from public.staff where name = '看護師 A'$$, '42501', null, '職員は、削除できない');
select is((select count(*) from public.staff), 2::bigint, '職員が、全員（先に登録済みの職員を含む）見える');
select throws_ok($$update public.staff set profile_id = '00000000-0000-0000-0000-000000000002' where name = '看護師 A'$$, '42501', null,
  '職員とアカウントの紐付けは、画面の利用者には変更できない');
select throws_ok($$insert into public.staff (name, profile_id) values ('紐付け付き', '00000000-0000-0000-0000-000000000002')$$, '42501', null,
  '職員の追加で、アカウントを紐付けることもできない');
reset role;

-- 厨房: 見えるが、変更できない
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.staff), 2::bigint, '厨房は、職員が見える（誰からの依頼か、見るため）');
select throws_ok($$insert into public.staff (name) values ('厨房が追加')$$, '42501', null, '厨房は、職員を追加できない');
with u as (update public.staff set name = '改ざん' returning 1)
select is((select count(*) from u), 0::bigint, '厨房は、職員を変更できない（0 行）');
reset role;

-- 無効化されたユーザー: 見えない・変更できない
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000006', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.staff), 0::bigint, '無効化されたユーザーは、職員が見えない');
with u as (update public.staff set name = '乗っ取り' where name = '看護師 A' returning 1)
select is((select count(*) from u), 0::bigint, '無効化されたユーザーは、職員を変更できない');
reset role;

-- 匿名
set local role anon;
select throws_ok($$select * from public.staff$$, '42501', null, '匿名は、職員を見られない');
reset role;

select * from finish();
rollback;
