-- 初回設定（最初の管理者と、施設名などの設定）のテスト
begin;
select no_plan();

-- 空の状態にする（このトランザクションの中だけ。最後に rollback される）
-- 外部キーの順序: 余り・利用者 → ユーザー（プロファイルも、一緒に消える）
-- 設定（app_settings）の 1 行は、migration が作ったもの。名前は「（未設定）」のまま
delete from public.leftovers;
delete from public.residents;
delete from auth.users;

-- ---- 設定が必要な状態 ----
select is(public.is_setup_needed(), true, '空の DB では、初回設定が必要');
set local role anon;
select is(public.is_setup_needed(), true, '未ログイン（anon）でも、確認できる（真偽だけ）');
reset role;

-- 【旧トリガーの廃止】auth.users に、ユーザーが追加されても（自己登録と同じ）、管理者に、ならない
insert into auth.users (id, email, created_at) values ('00000000-0000-0000-0000-0000000000d1', 'signup-attacker@example.test', now());
select is((select count(*) from public.profiles)::int, 0, '【安全】自己登録で作られたユーザーは、プロファイルを持たない（管理者になれない）');
select is((select name from public.app_settings), '（未設定）', '【安全】自己登録では、設定も書き換えられない');
select is(public.is_setup_needed(), true, 'まだ、初回設定が必要（自己登録では、設定済みにならない）');

-- ---- 権限: アプリのサーバー（service_role）だけが、呼べる ----
set local role anon;
select throws_ok($$select public.setup_first_owner('00000000-0000-0000-0000-0000000000d1', '管理者', '名前', null, null)$$, '42501', null, '【権限】未ログイン（anon）は、初回設定を呼べない');
reset role;

insert into auth.users (id, email, created_at) values ('00000000-0000-0000-0000-0000000000d9', 'logged-in@example.test', now());
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000d9","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.setup_first_owner('00000000-0000-0000-0000-0000000000d1', '管理者', '名前', null, null)$$, '42501', null, '【権限】ログイン済み（authenticated）でも、初回設定を呼べない');
reset role;

-- ---- service_role: 入力の検証 ----
set local role service_role;
select throws_ok($$select public.setup_first_owner('00000000-0000-0000-0000-0000000000d1', '管理者', '   ', null, null)$$, '23514', null, '表示名（画面に出す名前）が空では、作れない');
select throws_ok($$select public.setup_first_owner('00000000-0000-0000-0000-0000000000d1', '  ', 'W', null, null)$$, '23514', null, '管理者の表示名が空では、作れない');
select throws_ok($$select public.setup_first_owner(gen_random_uuid(), '管理者', '名前', null, null)$$, 'P0002', null, '存在しないユーザーは、管理者にできない');
reset role;
update auth.users set created_at = now() - interval '1 day' where id = '00000000-0000-0000-0000-0000000000d1';
set local role service_role;
select throws_ok($$select public.setup_first_owner('00000000-0000-0000-0000-0000000000d1', '管理者', '名前', null, null)$$, 'P0002', null, '【安全】作成から 10 分より前のユーザーは、管理者にできない');
reset role;
select is((select name from public.app_settings), '（未設定）', '失敗した設定では、何も変わらない');
select is((select count(*) from public.profiles)::int, 0, '失敗した設定では、プロファイルも作られない');

-- 【回帰】Supabase の API（authenticator ロール）では、pg-safeupdate が、WHERE の無い UPDATE を拒否する。
-- このテストは postgres ロールで動き、safeupdate を読み込めないため、関数の中身で確かめる
select matches(
  (select prosrc from pg_proc where oid = 'public.setup_first_owner(uuid,text,text,text,text)'::regprocedure),
  'update public\.app_settings[^;]*\swhere\s+id\s*;',
  'app_settings の UPDATE に、WHERE がある（safeupdate で拒否されない）'
);

-- ---- service_role: 成功 ----
insert into auth.users (id, email, created_at) values ('00000000-0000-0000-0000-0000000000d2', 'first-owner@example.test', now());
set local role service_role;
select lives_ok($$select public.setup_first_owner('00000000-0000-0000-0000-0000000000d2', '  最初の管理者  ', '  サンプル施設 × サンプル厨房  ', 'サンプル施設', '  ')$$, '最初のユーザーを、管理者として、設定と一緒に作れる');
reset role;
select is((select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000d2'), 'owner', '管理者（owner）になる');
select ok((select is_active from public.profiles where id = '00000000-0000-0000-0000-0000000000d2'), '有効');
select is((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000d2'), '最初の管理者', '表示名は、前後の空白を除く');
select is((select name from public.app_settings), 'サンプル施設 × サンプル厨房', '画面に出す名前（前後の空白を除く）');
select is((select facility_name from public.app_settings), 'サンプル施設', '施設名');
select is((select kitchen_name from public.app_settings), null::text, '空の厨房名は、null');
select is((select count(*) from public.cooking_types)::int > 0, true, '初期マスタ（炊き方）は、残っている');
select is((select count(*) from public.allergens)::int, 29, '初期マスタ（アレルゲン）は、国の 29 品目のまま');
select is((select count(*) from public.soup_forms where is_none)::int, 1, '「汁なし」も、残っている');
select is((select count(*) from public.app_settings)::int, 1, '設定は、1 行のまま');

-- ---- 2 回目は、拒否される ----
select is(public.is_setup_needed(), false, '設定後は、初回設定は不要');
insert into auth.users (id, email, created_at) values ('00000000-0000-0000-0000-0000000000d3', 'second@example.test', now());
set local role service_role;
select throws_ok($$select public.setup_first_owner('00000000-0000-0000-0000-0000000000d3', '2 人目', '2 回目', null, null)$$, '23514', null, '【安全】2 回目の初回設定は、拒否される（2 人目の管理者は、作れない）');
reset role;
select is((select name from public.app_settings), 'サンプル施設 × サンプル厨房', '名前は、書き換えられない');
select is((select count(*) from public.profiles where role = 'owner')::int, 1, '管理者は、1 人のまま');

select * from finish();
rollback;
