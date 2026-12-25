-- アカウント管理（システム管理者だけが、アカウントを追加・変更できる）のテスト
begin;
select no_plan();

insert into auth.users (id, email, created_at) values
  ('00000000-0000-0000-0000-000000000001', 'owner1@example.test', now() - interval '30 days'),
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test',   now() - interval '30 days'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test',    now() - interval '30 days'),
  ('00000000-0000-0000-0000-000000000005', 'owner1b@example.test', now() - interval '30 days'),
  ('00000000-0000-0000-0000-0000000000f1', 'new-recent@example.test', now()),
  ('00000000-0000-0000-0000-0000000000f2', 'new-stale@example.test',  now() - interval '1 day'),
  ('00000000-0000-0000-0000-0000000000f3', 'new-recent2@example.test', now());

insert into public.profiles (id, display_name, role) values
  ('00000000-0000-0000-0000-000000000001', 'オーナー',   'owner'),
  ('00000000-0000-0000-0000-000000000002', '介護施設',       'facility'),
  ('00000000-0000-0000-0000-000000000004', '厨房',           'kitchen'),
  ('00000000-0000-0000-0000-000000000005', 'オーナー B', 'owner');

-- ---- システム管理者以外は、何もできない ----
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.list_accounts()), 0::bigint, '介護施設には、アカウントの一覧が見えない');
select throws_ok($$select public.create_account_profile('00000000-0000-0000-0000-0000000000f1', '勝手に作る', 'owner')$$, '42501', null, '【権限】介護施設は、アカウントを追加できない');
select throws_ok($$select public.set_account_role('00000000-0000-0000-0000-000000000002', 'owner')$$, '42501', null, '【権限】介護施設は、自分をシステム管理者にできない');
select throws_ok($$select public.set_account_role('00000000-0000-0000-0000-000000000004', 'facility')$$, '42501', null, '介護施設は、他人のロールを変更できない');
select throws_ok($$select public.set_account_active('00000000-0000-0000-0000-000000000004', false)$$, '42501', null, '介護施設は、他人を無効にできない');
select throws_ok($$select public.record_password_reset('00000000-0000-0000-0000-000000000004')$$, '42501', null, '介護施設は、パスワードの再発行を記録できない');
select throws_ok($$update public.profiles set role = 'owner' where id = '00000000-0000-0000-0000-000000000002'$$, '42501', null, '【権限】テーブルを直接書き換えて、ロールを変えることもできない');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.list_accounts()), 0::bigint, '厨房にも、アカウントの一覧は見えない');
select throws_ok($$select public.create_account_profile('00000000-0000-0000-0000-0000000000f1', '勝手に作る', 'kitchen')$$, '42501', null, '【権限】厨房は、アカウントを追加できない');
select throws_ok($$select public.set_account_active('00000000-0000-0000-0000-000000000002', false)$$, '42501', null, '厨房は、他人を無効にできない');
reset role;

set local role anon;
select throws_ok($$select * from public.list_accounts()$$, '42501', null, '匿名は、一覧を見られない');
select throws_ok($$select public.create_account_profile('00000000-0000-0000-0000-0000000000f1', 'x', 'kitchen')$$, '42501', null, '匿名は、アカウントを追加できない');
reset role;

-- ---- システム管理者 ----
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

select is((select count(*) from public.list_accounts()), 4::bigint, '一覧に、アカウントが 4 人出る');
select is((select email from public.list_accounts() where id = '00000000-0000-0000-0000-000000000002'), 'facility@example.test', '一覧に、メールアドレスが出る');

-- 追加
select lives_ok($$select public.create_account_profile('00000000-0000-0000-0000-0000000000f1', '  新しい職員  ', 'kitchen')$$, 'システム管理者は、作ったばかりのユーザーに、プロファイルを付けられる');
select is((select display_name || '/' || role::text || '/' || is_active::text from public.profiles where id = '00000000-0000-0000-0000-0000000000f1'), '新しい職員/kitchen/true', '表示名は前後の空白を除く。ロール・有効が設定される');
select throws_ok($$select public.create_account_profile('00000000-0000-0000-0000-0000000000f1', '二重', 'kitchen')$$, '23505', null, '同じユーザーに、二度は付けられない');
select throws_ok($$select public.create_account_profile('00000000-0000-0000-0000-0000000000f2', '古い', 'kitchen')$$, 'P0002', null, '【安全】作成から 10 分より前のユーザーは、取り込めない');
select throws_ok($$select public.create_account_profile(gen_random_uuid(), '存在しない', 'kitchen')$$, 'P0002', null, '存在しないユーザーには、付けられない');
select throws_ok($$select public.create_account_profile('00000000-0000-0000-0000-0000000000f3', '   ', 'kitchen')$$, '23514', null, '表示名が空では、作れない');
select throws_ok($$select public.create_account_profile('00000000-0000-0000-0000-0000000000f3', repeat('あ', 101), 'kitchen')$$, '23514', null, '表示名が長すぎると、作れない');
select throws_ok($$select public.create_account_profile('00000000-0000-0000-0000-0000000000f3', 'ロールなし', null)$$, '23502', null, 'ロールがないと、作れない');
select is((select count(*) from public.profiles where id = '00000000-0000-0000-0000-0000000000f3'), 0::bigint, '失敗した追加では、何も作られない');

-- ロールの変更
select lives_ok($$select public.set_account_role('00000000-0000-0000-0000-000000000004', 'facility')$$, 'システム管理者は、他人のロールを変更できる');
select is((select role::text from public.profiles where id = '00000000-0000-0000-0000-000000000004'), 'facility', 'ロールが変わっている');
select throws_ok($$select public.set_account_role('00000000-0000-0000-0000-000000000001', 'kitchen')$$, '23514', null, '【保護】自分自身のロールは、変更できない');
select throws_ok($$select public.set_account_role(gen_random_uuid(), 'kitchen')$$, 'P0002', null, '存在しないアカウントは、変更できない');
select throws_ok($$select public.set_account_role('00000000-0000-0000-0000-000000000004', null)$$, '23502', null, 'ロールがないと、変更できない');

-- 有効・無効
select lives_ok($$select public.set_account_active('00000000-0000-0000-0000-000000000004', false)$$, 'システム管理者は、他人を無効にできる');
select is((select is_active from public.profiles where id = '00000000-0000-0000-0000-000000000004'), false, '無効になっている');
select is((select is_active from public.list_accounts() where id = '00000000-0000-0000-0000-000000000004'), false, '一覧にも、無効と出る（残る）');
select lives_ok($$select public.set_account_active('00000000-0000-0000-0000-000000000004', true)$$, '有効に戻せる');
select throws_ok($$select public.set_account_active('00000000-0000-0000-0000-000000000001', false)$$, '23514', null, '【保護】自分自身は、無効にできない');
select throws_ok($$select public.set_account_active(gen_random_uuid(), false)$$, 'P0002', null, '存在しないアカウントは、無効にできない');

-- 最後のシステム管理者の保護: もう 1 人のシステム管理者（B）を外すと、残るのは自分（A）。
-- A と B の、どちらかを外すとき、もう一方が残っていること
select lives_ok($$select public.set_account_role('00000000-0000-0000-0000-000000000005', 'facility')$$, '別のシステム管理者が、もう 1 人いるので、B を外せる（A が残る）');
select lives_ok($$select public.set_account_role('00000000-0000-0000-0000-000000000005', 'owner')$$, 'B を、システム管理者に戻す');
reset role;

-- B（別のシステム管理者）から A を外そうとする → 自分自身ではないので、A が最後ではないなら可。A を外した結果、B が残るので可。
-- そのあと、B（最後の 1 人）が、A を外した状態で、自分を外すことはできない（自分自身の保護）。
-- 最後の 1 人の保護そのものを確認するため、A を無効にしたあと、B から「A を有効に戻す前に」別の管理者を外せないことを見る。
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000005', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.set_account_active('00000000-0000-0000-0000-000000000001', false)$$, 'B は、A を無効にできる（B が残る）');
select throws_ok($$select public.set_account_active('00000000-0000-0000-0000-000000000005', false)$$, '23514', null, '自分自身は、無効にできない（最後の 1 人でも、自分でもある）');
reset role;

-- 最後のシステム管理者の保護（自分以外で、最後の 1 人になるケース）:
-- 新しいシステム管理者 C を作って、C から B（最後ではない）を外す → 可。C から B を外した後、A は無効なので、C が最後。
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000005', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.set_account_role('00000000-0000-0000-0000-0000000000f1', 'owner')$$, 'B は、新しい職員をシステム管理者にできる');
select lives_ok($$select public.set_account_active('00000000-0000-0000-0000-0000000000f1', false)$$, '（C を無効にする: B が残る）');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000f1', 'role', 'authenticated')::text, true);
set local role authenticated;
select is(public.current_user_role()::text, null, '無効にされたアカウントは、ロールを持たない扱いになる');
select throws_ok($$select public.set_account_role('00000000-0000-0000-0000-000000000002', 'kitchen')$$, '42501', null, '【権限】無効にされたシステム管理者は、何もできない');
select is((select count(*) from public.list_accounts()), 0::bigint, '無効にされたシステム管理者には、一覧も見えない');
reset role;

-- ---- パスワード再発行の記録と、監査ログ ----
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000005', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.record_password_reset('00000000-0000-0000-0000-000000000002')$$, 'システム管理者は、パスワードの再発行を記録できる');
select throws_ok($$select public.record_password_reset(gen_random_uuid())$$, 'P0002', null, '存在しないアカウントは、記録できない');
select ok((select count(*) from public.audit_logs where table_name = 'auth.users' and record_id = '00000000-0000-0000-0000-000000000002'
           and new_data ->> 'event' = 'password_reset' and actor_id = '00000000-0000-0000-0000-000000000005') = 1,
  '監査ログに、誰が・誰の・パスワードを再発行したかが残る（パスワードそのものは、残らない）');
select ok((select bool_and(not (new_data ? 'password')) from public.audit_logs where table_name = 'auth.users'), '監査ログに、パスワードの値は含まれない');
select ok((select count(*) from public.audit_logs where table_name = 'profiles' and action = 'UPDATE'
           and old_data ->> 'role' = 'kitchen' and new_data ->> 'role' = 'facility' and actor_id = '00000000-0000-0000-0000-000000000001') >= 1,
  '監査ログに、ロール変更（誰が・前 → 後）が残る');
select ok((select count(*) from public.audit_logs where table_name = 'profiles' and action = 'INSERT'
           and (new_data ->> 'id') = '00000000-0000-0000-0000-0000000000f1') = 1, '監査ログに、アカウントの追加が残る');
select throws_ok($$update public.audit_logs set action = 'DELETE'$$, '42501', null, '監査ログは、書き換えられない');
reset role;

-- 厨房・介護施設には、監査ログは見えない
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.audit_logs), 0::bigint, '介護施設には、監査ログが見えない');
reset role;

select * from finish();
rollback;
