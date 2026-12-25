-- Slack の設定（Webhook の URL は秘密。システム管理者だけが、関数で、設定・解除・状態の確認ができる）
begin;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner1@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test');
insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-000000000001', 'オーナー', 'owner', true),
  ('00000000-0000-0000-0000-000000000002', '介護施設', 'facility', true),
  ('00000000-0000-0000-0000-000000000004', '厨房',     'kitchen', true);

-- ---- 介護施設・厨房: テーブルも、関数も、使えない ----
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select * from public.slack_settings$$, '42501', null, '【秘密】介護施設は、テーブルを読めない');
select throws_ok($$select public.set_slack_webhook('https://hooks.slack.com/services/T0/B0/xxxx')$$, '42501', null, '介護施設は、設定できない');
select throws_ok($$select * from public.get_slack_webhook_status()$$, '42501', null, '介護施設は、状態を見られない');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select * from public.slack_settings$$, '42501', null, '【秘密】厨房も、テーブルを読めない');
select throws_ok($$select public.set_slack_webhook('https://hooks.slack.com/services/T0/B0/xxxx')$$, '42501', null, '厨房は、設定できない');
reset role;

set local role anon;
select throws_ok($$select * from public.slack_settings$$, '42501', null, '未ログインは、テーブルを読めない');
select throws_ok($$select public.set_slack_webhook('https://hooks.slack.com/services/T0/B0/xxxx')$$, '42501', null, '未ログインは、設定できない');
reset role;

-- ---- システム管理者 ----
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select configured from public.get_slack_webhook_status()), false, '最初は、未設定');
select throws_ok($$select * from public.slack_settings$$, '42501', null, '【秘密】システム管理者も、テーブルは直接読めない（関数だけ）');
select throws_ok($$select public.set_slack_webhook('https://example.com/services/T0/B0/xxxx')$$, '23514', null, 'Slack 以外の URL は、保存できない');
select throws_ok($$select public.set_slack_webhook('http://hooks.slack.com/services/T0/B0/xxxx')$$, '23514', null, 'https 以外は、保存できない');
select lives_ok($$select public.set_slack_webhook('  https://hooks.slack.com/services/T0/B0/abcd  ')$$, '前後の空白を除いて、保存できる');
select is((select configured from public.get_slack_webhook_status()), true, '設定済みになる');
select is((select last4 from public.get_slack_webhook_status()), 'abcd', '状態は、末尾 4 文字だけを返す');
select lives_ok($$select public.set_slack_webhook('https://hooks.slack.com/services/T0/B0/wxyz')$$, '上書きできる');
select is((select last4 from public.get_slack_webhook_status()), 'wxyz', '上書きされている');
reset role;

select is((select webhook_url from public.slack_settings), 'https://hooks.slack.com/services/T0/B0/wxyz', '保存された URL（サービスロールなら読める）');
select is((select count(*) from public.audit_logs where table_name = 'slack_settings'), 2::bigint, '操作ログには、設定（INSERT）と上書き（UPDATE）が残る');
select is((select count(*) from public.audit_logs where table_name = 'slack_settings' and new_data::text like '%hooks%'), 0::bigint, '【秘密】操作ログに、URL は残らない');

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$select public.set_slack_webhook('')$$, '空で保存すると、解除される');
select is((select configured from public.get_slack_webhook_status()), false, '未設定に戻る');
reset role;
select is((select count(*) from public.slack_settings), 0::bigint, '行が、消えている');

select * from finish();
rollback;
