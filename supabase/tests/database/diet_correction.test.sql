-- 基本食箋の訂正（同じ開始の日・食事で、出し直す）
--   ・反映済みの版は、その反映より後に送った依頼で、置き換えられる（古い版は、残る）
--   ・承認待ちで並んでいた依頼は、後から承認するほうを断る（承認の順番によらない）
--   ・基本食箋と同じ開始の、期間限定の変更も、送れる
begin;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000002', 'facility@example.test'),
  ('00000000-0000-0000-0000-000000000004', 'kitchen@example.test');
insert into public.profiles (id, display_name, role, is_active) values
  ('00000000-0000-0000-0000-000000000002', '介護施設', 'facility', true),
  ('00000000-0000-0000-0000-000000000004', '厨房',     'kitchen',  true);

create function pg_temp.jd(n int) returns date language sql stable
as $$ select (now() at time zone 'Asia/Tokyo')::date + n $$;

-- 食箋（JSON）。主食の炊き方で、どの版が使われたかを見分ける
create temp table pj (k text primary key, j jsonb not null);
insert into pj (k, j)
select v.k, jsonb_build_object(
  'staple_cooking_type_id', (select id from public.cooking_types where name = v.cooking),
  'staple_portion_size_id', (select id from public.portion_sizes where name = '普通'),
  'side_form_id', (select id from public.side_forms where name = '普通'),
  'soup_form_id', (select id from public.soup_forms where name = '具あり'))
from (values ('normal', '普通'), ('soft', '軟飯'), ('porridge', '粥')) as v(k, cooking);
grant select on pj to authenticated;

create temp table res (k text primary key, id uuid not null);
grant select on res to authenticated;
insert into res values
  ('a', private.admit_resident('訂正 一郎', null, 1, 101, pg_temp.jd(0), 'asa', (select j from pj where k = 'normal'), '{"status":"none"}'::jsonb)),
  ('b', private.admit_resident('順番 二郎', null, 1, 102, pg_temp.jd(-10), 'asa', (select j from pj where k = 'normal'), '{"status":"none"}'::jsonb));

create function pg_temp.act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

-- 介護施設として、基本食箋の変更を送る
create function pg_temp.send(p_res text, p_day int, p_meal public.meal_slot, p_profile text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform pg_temp.act_as('00000000-0000-0000-0000-000000000002');
  select public.submit_request(
    p_kind => 'diet_change', p_resident_id => (select id from res where k = p_res),
    p_start_date => pg_temp.jd(p_day), p_start_meal => p_meal,
    p_payload => jsonb_build_object('profile', (select j from pj where k = p_profile))) into v;
  return v;
end $$;

-- 厨房として、承認する
create function pg_temp.approve(p_request uuid) returns void language plpgsql as $$
begin
  perform pg_temp.act_as('00000000-0000-0000-0000-000000000004');
  perform public.approve_request(p_request);
end $$;

-- 食箋の計算で使われる、炊き方の名前
create function pg_temp.cook(p_res text, p_day int, p_meal public.meal_slot) returns text language sql as $$
  select ct.name from public.meal_plan(pg_temp.jd(p_day), pg_temp.jd(p_day)) p
  join public.cooking_types ct on ct.id = p.staple_cooking_type_id
  where p.resident_id = (select id from res where k = p_res) and p.meal = p_meal
$$;

create temp table req (k text primary key, id uuid not null);

-- ------------------------------------------------------------
-- 入所のときの食箋を、同じ開始で訂正する
-- ------------------------------------------------------------
select lives_ok($$insert into req values ('fix1', pg_temp.send('a', 0, 'asa', 'soft'))$$, '入所時と同じ開始の訂正を、送れる');
select is(pg_temp.cook('a', 0, 'asa'), '普通', '承認されるまでは、元のまま');
select lives_ok($$select pg_temp.approve((select id from req where k = 'fix1'))$$, '承認できる');
select is(pg_temp.cook('a', 0, 'asa'), '軟飯', '訂正した内容が、使われる');

-- ------------------------------------------------------------
-- 承認済みの訂正を、もう一度、同じ開始で訂正する
-- ------------------------------------------------------------
select lives_ok($$insert into req values ('fix2', pg_temp.send('a', 0, 'asa', 'porridge'))$$, '承認済みの変更と同じ開始でも、送れる');
select lives_ok($$select pg_temp.approve((select id from req where k = 'fix2'))$$, '承認できる');
select is(pg_temp.cook('a', 0, 'asa'), '粥', '最後に訂正した内容が、使われる');
select is((select count(*) from public.diet_profiles where resident_id = (select id from res where k = 'a')), 3::bigint,
  '訂正前の版も、残る');

-- ------------------------------------------------------------
-- 承認待ちが 2 件: 送った順に承認しても、逆でも、2 件目は断る
-- ------------------------------------------------------------
select lives_ok($$insert into req values ('p1', pg_temp.send('b', 5, 'asa', 'soft')), ('p2', pg_temp.send('b', 5, 'asa', 'porridge'))$$,
  '同じ開始の依頼を、2 件送れる');
select lives_ok($$select pg_temp.approve((select id from req where k = 'p1'))$$, '先に送ったほうを承認する');
select throws_ok($$select pg_temp.approve((select id from req where k = 'p2'))$$, '23505', null, '後から承認するほうは、断る');
select is(pg_temp.cook('b', 5, 'asa'), '軟飯', '先に承認した内容のまま');

select lives_ok($$insert into req values ('q1', pg_temp.send('b', 8, 'asa', 'soft')), ('q2', pg_temp.send('b', 8, 'asa', 'porridge'))$$,
  '別の日にも、2 件送る');
select lives_ok($$select pg_temp.approve((select id from req where k = 'q2'))$$, '後に送ったほうを、先に承認する');
select throws_ok($$select pg_temp.approve((select id from req where k = 'q1'))$$, '23505', null, '古い依頼で、上書きできない');
select is(pg_temp.cook('b', 8, 'asa'), '粥', '後に送った内容のまま');
select is((select status::text from public.requests where id = (select id from req where k = 'q1')), 'pending',
  '断った依頼は、承認待ちのまま');

-- ------------------------------------------------------------
-- 基本食箋と同じ開始の、期間限定の変更
-- ------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-000000000002');
select lives_ok($$select public.submit_request(
  p_kind => 'temporary_change', p_resident_id => (select id from res where k = 'b'),
  p_start_date => pg_temp.jd(5), p_start_meal => 'asa', p_end_date => pg_temp.jd(6), p_end_meal => 'yoru',
  p_payload => jsonb_build_object('profile', (select j from pj where k = 'porridge')))$$,
  '基本食箋の版と同じ開始でも、期間限定の変更を送れる');
select lives_ok($$select pg_temp.approve((select id from public.requests where kind = 'temporary_change' and resident_id = (select id from res where k = 'b')))$$,
  '承認できる');
select is(pg_temp.cook('b', 5, 'asa'), '粥', '期間中は、期間限定の食箋');
select is(pg_temp.cook('b', 7, 'asa'), '軟飯', '期間のあとは、基本食箋');

select * from finish();
rollback;
