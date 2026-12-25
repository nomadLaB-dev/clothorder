-- Slack 通知のための、通知の取得（施設は、自分が送った依頼の通知を引ける。通知の一覧は、見えないまま）
begin;
select no_plan();

delete from public.leftovers;
delete from public.residents;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test'),
  ('00000000-0000-0000-0000-000000000006', 'inactive@example.test');

insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-000000000002', '介護施設', 'facility', true),
  ('00000000-0000-0000-0000-000000000004', '厨房',     'kitchen', true),
  ('00000000-0000-0000-0000-000000000006', '無効',     'facility', false);

create temp table ids (resident_id uuid, request_id uuid);
grant select on ids to authenticated;

-- 利用者と、依頼（欠食）を作り、その依頼の通知を、直接、1 件足す
select private.admit_resident('N 通知', null, null, '201', date '2026-12-01', 'asa',
  (select jsonb_build_object('staple_cooking_type_id', c.id, 'staple_portion_size_id', ps.id, 'side_form_id', s.id, 'soup_form_id', p.id)
     from public.cooking_types c, public.portion_sizes ps, public.side_forms s, public.soup_forms p
    where c.name = '普通' and ps.name = '普通' and s.name = '普通' and p.name = '具あり'),
  jsonb_build_object('status', 'none'));

insert into public.requests (resident_id, kind, start_date, start_meal)
select id, 'cancellation', date '2099-01-01', 'asa' from public.residents where name = 'N 通知';

insert into ids
select resident_id, id from public.requests where kind = 'cancellation';

insert into public.notifications (kind, resident_id, request_id, payload)
select 'request_received', resident_id, request_id, '{"request_kind":"cancellation"}'::jsonb from ids;

-- ---- 介護施設: 通知の一覧は見えないが、その依頼の通知は引ける ----
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.notifications where request_id = (select request_id from ids)), 0::bigint,
  '介護施設は、通知の一覧（テーブル）を読めない');
select is((select kind::text from public.notification_for_request((select request_id from ids)) where payload ->> 'request_kind' = 'cancellation'),
  'request_received', '介護施設は、送った依頼の通知を、引ける');
select is((select count(*) from public.notification_for_request(gen_random_uuid())), 0::bigint, '存在しない依頼は、0 件');
reset role;

-- ---- 厨房 ----
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.notification_for_request((select request_id from ids))), 1::bigint, '厨房も、引ける');
reset role;

-- ---- 無効なユーザー・未ログイン ----
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000006', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select * from public.notification_for_request((select request_id from ids))$$, '42501', null, '無効なユーザーは、引けない');
reset role;

set local role anon;
select throws_ok($$select * from public.notification_for_request(gen_random_uuid())$$, '42501', null, '未ログイン（anon）は、実行できない');
reset role;

select * from finish();
rollback;
