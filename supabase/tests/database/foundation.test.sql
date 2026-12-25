-- 土台（プロファイル・設定・RLS）のテスト
-- 実行: supabase test db
begin;
select plan(30);
-- 検食の行（migration が作る）は、この試験の数に入れない（検食は tasting_resident.test.sql で確かめる）
delete from public.residents where is_tasting;

-- ------------------------------------------------------------
-- 準備（postgres ロールで投入。RLS の対象外）
--   設定（app_settings）の 1 行と、初期マスタは、migration が作る。
-- ------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'clerk@example.test'),
  ('00000000-0000-0000-0000-000000000003', 'hub@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'inactive@example.test');

insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-000000000001', 'オーナー', 'owner',      true),
  ('00000000-0000-0000-0000-000000000002', '事務',     'facility', true),
  ('00000000-0000-0000-0000-000000000003', '厨房',     'kitchen',  true),
  ('00000000-0000-0000-0000-000000000004', '退職者',   'kitchen',  false);

-- ------------------------------------------------------------
-- 設定は、1 行だけ
-- ------------------------------------------------------------
select is((select count(*) from public.app_settings), 1::bigint,
  '設定（app_settings）は、migration が作った 1 行だけ');
select throws_ok($$insert into public.app_settings (id, name) values (false, '2 行目')$$, '23514', null,
  '設定の 2 行目は、作れない（id は常に true）');
select throws_ok($$insert into public.app_settings (name) values ('重複')$$, '23505', null,
  '設定の行は、重複して作れない');

-- ------------------------------------------------------------
-- 匿名（未ログイン）
-- ------------------------------------------------------------
set local role anon;

select throws_ok($$select * from public.profiles$$, '42501', null,
  '匿名は profiles を読めない');
select throws_ok($$select * from public.app_settings$$, '42501', null,
  '匿名は app_settings を読めない');
select throws_ok($$select public.is_active_user()$$, '42501', null,
  '匿名は権限判定の関数を実行できない');

reset role;

-- ------------------------------------------------------------
-- 施設事務としてログイン
-- ------------------------------------------------------------
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;

select is((select count(*) from public.profiles), 4::bigint,
  '事務は、ログインできる人を、全員（4 人）見られる');
select is((select count(*) from public.app_settings), 1::bigint,
  '事務は、設定を読める');

select ok(public.is_active_user(), 'is_active_user(): 有効なユーザーなら true');
select is(public.current_user_role(), 'facility'::public.user_role,
  'current_user_role() が自分のロールを返す');
select ok(public.has_role(array['facility', 'kitchen']::public.user_role[]),
  'has_role: 該当するロールなら true');
select ok(not public.has_role(array['owner']::public.user_role[]),
  'has_role: 該当しないロールなら false');

-- 権限昇格の防止（旧システムの弱点）
select throws_ok($$update public.profiles set role = 'owner'
                   where id = '00000000-0000-0000-0000-000000000002'$$, '42501', null,
  '【権限昇格の防止】自分の role を書き換えられない');
select throws_ok($$update public.profiles set is_active = false
                   where id = '00000000-0000-0000-0000-000000000002'$$, '42501', null,
  '自分の is_active を書き換えられない');

select lives_ok($$update public.profiles set display_name = '事務（改名）'
                  where id = '00000000-0000-0000-0000-000000000002'$$,
  '自分の表示名は変更できる');
select is((select display_name from public.profiles
           where id = '00000000-0000-0000-0000-000000000002'), '事務（改名）',
  '表示名が変更されている');

with u as (
  update public.profiles set display_name = '乗っ取り'
  where id = '00000000-0000-0000-0000-000000000003' returning 1
)
select is((select count(*) from u), 0::bigint,
  '他人の表示名は変更できない（0 行）');

select throws_ok($$insert into public.profiles (id, display_name, role)
                   values ('00000000-0000-0000-0000-0000000000ff', '不正', 'owner')$$, '42501', null,
  'クライアントからはプロファイルを作れない');
select throws_ok($$delete from public.profiles
                   where id = '00000000-0000-0000-0000-000000000003'$$, '42501', null,
  'クライアントからはプロファイルを削除できない');

with u as (
  update public.app_settings set name = '改ざん' returning 1
)
select is((select count(*) from u), 0::bigint,
  '事務は、設定を変更できない（0 行）');

reset role;

-- ------------------------------------------------------------
-- 厨房としてログイン（1 合のグラム数は変えられるが、名前は変えられない）
-- ------------------------------------------------------------
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000003', 'role', 'authenticated')::text, true);
set local role authenticated;

with u as (
  update public.app_settings set grams_per_go = 160 returning 1
)
select is((select count(*) from u), 1::bigint,
  '厨房は、1 合のグラム数を変更できる');

select throws_ok($$update public.app_settings set name = '厨房が改名'$$, '42501', null,
  '厨房は、画面に出す名前を変更できない（owner だけ）');
select throws_ok($$update public.app_settings set facility_name = '厨房が改名'$$, '42501', null,
  '厨房は、施設名を変更できない（owner だけ）');

reset role;

-- ------------------------------------------------------------
-- owner としてログイン
-- ------------------------------------------------------------
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

with u as (
  update public.app_settings set name = '新名称', facility_name = '施設A', kitchen_name = '厨房A' returning 1
)
select is((select count(*) from u), 1::bigint,
  'owner は、名前・施設名・厨房名を変更できる');
select is((select name from public.app_settings), '新名称',
  '名前が変更されている');

select throws_ok($$insert into public.app_settings (id, name) values (false, '勝手に作る')$$, '42501', null,
  'クライアントからは設定の行を作れない');
select throws_ok($$delete from public.app_settings$$, '42501', null,
  'クライアントからは設定の行を削除できない');

reset role;

-- ------------------------------------------------------------
-- 無効化されたユーザー
-- ------------------------------------------------------------
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;

select is((select count(*) from public.profiles), 0::bigint,
  '無効化されたユーザーは、何も見えない（profiles）');
select is((select count(*) from public.app_settings), 0::bigint,
  '無効化されたユーザーは、何も見えない（app_settings）');
select ok(not public.is_active_user(), 'is_active_user(): 無効なユーザーなら false');

reset role;

select * from finish();
rollback;
