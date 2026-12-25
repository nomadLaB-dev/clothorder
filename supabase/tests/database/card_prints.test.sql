-- 食札の印刷の記録のテスト
begin;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test'),
  ('00000000-0000-0000-0000-000000000006', 'inactive@example.test');

insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-000000000002', '介護施設', 'facility', true),
  ('00000000-0000-0000-0000-000000000004', '厨房',     'kitchen',  true),
  ('00000000-0000-0000-0000-000000000006', '退職者',   'kitchen',  false);

create temp table pj as
select jsonb_build_object(
  'staple_cooking_type_id', (select id from public.cooking_types where name = '普通'),
  'staple_portion_size_id', (select id from public.portion_sizes where name = '普通'),
  'side_form_id', (select id from public.side_forms where name = '普通'),
  'soup_form_id', (select id from public.soup_forms where name = '具あり')) as j;

select private.admit_resident('A', null, null, '101', date '2020-06-10', 'asa', (select j from pj), '{"status":"none"}');
select private.admit_resident('B', null, null, '102', date '2020-06-10', 'asa', (select j from pj), '{"status":"none"}');
create temp table r as select id, name from public.residents;
grant select on r to authenticated;

-- 権限
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$select public.record_card_prints(jsonb_build_array(jsonb_build_object('resident_id', (select id from r where name = 'A'),
  'effective_from', '2026-12-01', 'content', '{}'::jsonb, 'content_key', 'k')))$$, '42501', null, '【権限】介護施設は、印刷の記録を残せない');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
set local role authenticated;

select is(public.record_card_prints(jsonb_build_array(
  jsonb_build_object('resident_id', (select id from r where name = 'A'), 'effective_from', '2026-12-01', 'content', jsonb_build_object('staple', '普通'), 'content_key', 'A-v1'),
  jsonb_build_object('resident_id', (select id from r where name = 'B'), 'effective_from', '2026-12-01', 'content', jsonb_build_object('staple', '普通'), 'content_key', 'B-v1'))),
  2, '厨房は、複数枚の印刷を、まとめて記録できる');
select is((select count(*) from public.card_prints), 2::bigint, '2 件が、記録される');
select is((select printed_by from public.card_prints where content_key = 'A-v1'), '00000000-0000-0000-0000-000000000004'::uuid, '刷った人（個人アカウント）が残る');
select ok((select printed_at is not null from public.card_prints where content_key = 'A-v1'), '刷った日時が残る');
select is((select content ->> 'staple' from public.card_prints where content_key = 'A-v1'), '普通', '札の内容が残る');

-- A の札を、内容が変わったので、もう一度刷る
select pg_sleep(0.01);
select is(public.record_card_prints(jsonb_build_array(
  jsonb_build_object('resident_id', (select id from r where name = 'A'), 'effective_from', '2026-12-10', 'content', jsonb_build_object('staple', '軟飯'), 'content_key', 'A-v2'))), 1, '刷り直しを記録できる');
select is((select count(*) from public.card_prints where resident_id = (select id from r where name = 'A')), 2::bigint, '履歴は残る');
select is((select content_key from public.latest_card_prints() where resident_id = (select id from r where name = 'A')), 'A-v2', '最後に刷った記録が、利用者ごとに 1 件、取れる（A）');
select is((select content_key from public.latest_card_prints() where resident_id = (select id from r where name = 'B')), 'B-v1', '最後に刷った記録（B）');
select is((select count(*) from public.latest_card_prints()), 2::bigint, '利用者ごとに 1 件');

-- 入力の検証
select throws_ok($$select public.record_card_prints('[]'::jsonb)$$, '23514', null, '空の記録は、できない');
select throws_ok($$select public.record_card_prints('{}'::jsonb)$$, '23514', null, '配列でないと、記録できない');
select throws_ok($$select public.record_card_prints(null)$$, '23514', null, 'null は、記録できない');
select throws_ok($$select public.record_card_prints(jsonb_build_array(jsonb_build_object('resident_id', (select id from r where name = 'A'), 'effective_from', '2026-12-01')))$$, '23502', null, '内容がないと、記録できない');
select throws_ok($$select public.record_card_prints(jsonb_build_array(jsonb_build_object('resident_id', gen_random_uuid(), 'effective_from', '2026-12-01', 'content', '{}'::jsonb, 'content_key', 'x')))$$, 'P0002', null, '存在しない利用者は、記録できない');
select is((select count(*) from public.card_prints), 3::bigint, '失敗した記録では、何も残らない');

-- 直接の書き込みは、できない
select throws_ok($$insert into public.card_prints (resident_id, effective_from, content, content_key) select id, date '2026-12-01', '{}'::jsonb, 'x' from r limit 1$$, '42501', null, '印刷の記録を、直接追加できない');
select throws_ok($$update public.card_prints set content_key = 'x'$$, '42501', null, '印刷の記録を、直接書き換えられない');
select throws_ok($$delete from public.card_prints$$, '42501', null, '印刷の記録を、直接削除できない');
reset role;

-- 閲覧と、無効化されたユーザー
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.card_prints), 3::bigint, '介護施設も、閲覧できる');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000006', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*) from public.card_prints), 0::bigint, '無効化されたユーザーには、記録が見えない');
select is((select count(*) from public.latest_card_prints()), 0::bigint, '無効化されたユーザーには、最後の記録も出ない');
select throws_ok($$select public.record_card_prints(jsonb_build_array(jsonb_build_object('resident_id', (select id from r where name = 'A'), 'effective_from', '2026-12-01', 'content', '{}'::jsonb, 'content_key', 'x')))$$, '42501', null, '無効化されたユーザーは、記録できない');
reset role;

set local role anon;
select throws_ok($$select * from public.latest_card_prints()$$, '42501', null, '匿名は、読めない');
reset role;

select * from finish();
rollback;
