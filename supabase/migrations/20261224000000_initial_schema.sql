-- ClothOrder の初期スキーマ
--
-- このファイルは、空の Supabase のプロジェクトに、DB の一式（型・テーブル・関数・権限・初期データ・定期処理）を作る。
--
-- 運用の決まり
--   DB を使い始めたあと（supabase db push したあと）は、このファイルを、編集しない。
--   DB を変えるときは、supabase/migrations/ に、新しいファイルを足す。
--   （適用済みの環境は、このファイルを、もう一度は実行しないため）
--
-- 方針
--   * 1 つの施設と 1 つの厨房だけを扱う（単一テナント）。
--     施設名・厨房名・各種設定は、1 行だけの app_settings に置く。
--   * 認証は Supabase Auth（個人アカウント）。自己登録は無効（config.toml）で、アカウントは管理者が作る。
--   * RLS は「有効なユーザーか」と「ロール」だけで判定する。
--   * クライアントから変更できる列は、列の権限（GRANT）で最小限に絞る。
--   * 権限の判定に使う関数は SECURITY DEFINER とし、search_path を固定する。
--   * 食事の形態の変更と食事停止は、「介護施設の依頼 → 厨房の承認」を通してだけ反映する。
--     入所・退所・アレルギーの変更は、すぐ反映して、厨房に通知する。
--
-- 目次
--   1. 拡張機能・スキーマ・型     7. 食事の計画
--   2. 基盤                       8. 依頼・承認
--   3. マスタ                     9. 余り（お残し）
--   4. 施設の設定                10. 食札の印刷の記録
--   5. アカウント・初回設定      11. 通知
--   6. 利用者・職員              12. 監査ログ・提供記録
--                                13. 初期データ
--                                14. 監査のトリガー
--                                15. 定期処理

-- ============================================================
-- 1. 拡張機能・スキーマ・型
-- ============================================================

create extension if not exists btree_gist with schema extensions;

create extension if not exists pg_cron with schema pg_catalog;

-- クライアントに公開しない関数を置くスキーマ
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ロール
create type public.user_role as enum (
  'owner',     -- システム管理者
  'facility',  -- 介護施設（施設）: 利用者の登録、依頼の代理入力
  'kitchen'    -- 厨房: 承認、調理、食札の印刷、調理のマスタ
);

-- 食事の区分（朝・昼・夕）。この順で並ぶ。
create type public.meal_slot as enum ('asa', 'hiru', 'yoru');

-- アレルギーの確認状況。「なし」と「まだ確認していない」を、区別する（何も選んでいない状態が、どちらか分からないと危険）。
create type public.allergy_status as enum ('unconfirmed', 'none', 'present');

create type public.exception_kind as enum (
  'cancellation',  -- 欠食（提供しない）
  'diet_override'  -- 期間限定の変更（一時的に、食事内容を変える）
);

create type public.request_kind as enum (
  'admission',         -- 入所・再入所（新規の利用者の登録を含む）
  'discharge',         -- 退所・長期離脱
  'diet_change',       -- 基本食箋の変更（指定日の食事から、ずっと）
  'allergy_change',    -- アレルギーの変更
  'temporary_change',  -- 食箋の変更（期間限定）
  'cancellation',      -- 欠食（終了未定を含む）
  'resume',            -- 欠食の終了（再開）
  'snack_change'       -- おやつの変更
);

create type public.request_status as enum ('pending', 'approved', 'rejected', 'withdrawn');

create type public.leftover_status as enum ('active', 'used_up', 'discarded');

create type public.leftover_reason as enum (
  'cancellation',     -- 欠食で余った
  'vendor_allergen',  -- 業者の食事に、アレルゲンが入っていた
  'other'
);

create type public.notification_kind as enum (
  'request_received',  -- 承認が要る依頼が、届いた
  'admitted',          -- 入所（新規の利用者・再入所）が、反映された
  'discharged',        -- 退所が、反映された
  'allergy_changed'    -- アレルギーが、変更された
);

-- ============================================================
-- 2. 基盤（プロファイル・権限の判定・共通の関数）
-- ============================================================

-- ------------------------------------------------------------
-- プロファイル（ログインするユーザー。auth.users と 1 対 1）
-- ------------------------------------------------------------

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) > 0),
  role         public.user_role not null,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint profiles_display_name_len_check check (char_length(display_name) <= 100)
);

-- updated_at を自動更新する
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 権限判定の関数
--   ・無効化されたユーザー（is_active = false）は、ロールを持たない扱いにする。
--   ・RLS の中から profiles を直接参照すると再帰するため、SECURITY DEFINER で包む。
create function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
    and p.is_active
$$;

revoke all on function public.current_user_role() from public, anon;
grant execute on function public.current_user_role() to authenticated;

-- ログイン中で、かつ有効なユーザーか（RLS の「読める人」の条件）
create function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_user_role() is not null
$$;

revoke all on function public.is_active_user()    from public, anon;
grant execute on function public.is_active_user()    to authenticated;

-- ログイン中の有効なユーザーが、指定したロールのどれかを持つか
create function public.has_role(allowed public.user_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_user_role() = any (allowed), false)
$$;

revoke all on function public.has_role(public.user_role[]) from public, anon;
grant execute on function public.has_role(public.user_role[]) to authenticated;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
alter table public.profiles enable row level security;
create policy profiles_select
  on public.profiles for select to authenticated
  using (public.is_active_user());
create policy profiles_update_self
  on public.profiles for update to authenticated
  using (id = (select auth.uid()) and public.is_active_user())
  with check (id = (select auth.uid()) and public.is_active_user());

-- 日付 + 食事 を、時系列で比べられる通し番号にする（日付 × 3 + 朝0/昼1/夕2）
create function public.meal_slot_index(d date, m public.meal_slot)
returns bigint
language sql
immutable
parallel safe
set search_path = ''
as $$
  select (d - date '2000-01-01')::bigint * 3
         + case m when 'asa' then 0 when 'hiru' then 1 else 2 end
$$;

-- ============================================================
-- 3. マスタ（炊き方・量・提供量・副食・汁物・食具・制限・アレルゲン）
-- ============================================================

--  * マスタは削除しない（利用者の食箋が参照するため）。使わなくなったら is_active = false にする。
--  * 参照側は、素直な単一列の外部キー（例: diet_profiles.side_form_id → side_forms.id）にする。
--  * 主食は「炊き方」×「量」の 2 軸。提供量(g)は、炊飯前の米の重さ。

-- 炊き方（主食）: 普通・軟飯・粥・ミキサー。米を使わない主食（洋食セット等）も、ここに入れる。
create table public.cooking_types (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(btrim(name)) > 0),
  is_rice      boolean not null default true,   -- 米を炊くか（false なら量の指定は不要）
  card_label   text not null check (length(btrim(card_label)) > 0),  -- 食札の表記
  color        text not null default '#FFFFFF' check (color ~ '^#[0-9A-Fa-f]{6}$'),  -- 食札の色
  sort_order   int not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (name),
  constraint cooking_types_name_len_check       check (char_length(name) <= 100),
  constraint cooking_types_card_label_len_check check (char_length(card_label) <= 50)
);

-- 量: 大盛り・普通・少なめ
create table public.portion_sizes (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(btrim(name)) > 0),
  card_label   text not null default '',  -- 食札の略称（大／小。普通は空）
  sort_order   int not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (name),
  constraint portion_sizes_name_len_check       check (char_length(name) <= 100),
  constraint portion_sizes_card_label_len_check check (char_length(card_label) <= 50)
);

-- 提供量（炊き方 × 量 → 1 食あたりの炊飯前の米の重さと、水の量）
create table public.staple_portions (
  cooking_type_id  uuid not null references public.cooking_types (id) on delete cascade,
  portion_size_id  uuid not null references public.portion_sizes (id) on delete cascade,
  grams            numeric(6, 1) not null check (grams > 0 and grams <= 2000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  water_ml         numeric(6, 1)
                   constraint staple_portions_water_ml_check check (water_ml > 0 and water_ml <= 5000),
  primary key (cooking_type_id, portion_size_id)
);

comment on column public.staple_portions.water_ml is
  '1 食あたりの、炊く水の量（ml）。null は未設定。米の重さ（grams）と同じ、炊き方 × 量の組ごと。';

-- 副食の形態（普通・乱・きざみ・ミキサー）／汁物の形態（具あり・乱きざみ・具無し）
--   is_none = 「副食なし」「汁なし」。提供しない扱いで、調理指示の集計に、載せない。
create table public.side_forms (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(btrim(name)) > 0),
  card_label   text not null check (length(btrim(card_label)) > 0),
  color        text not null default '#FFFFFF' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order   int not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  is_none      boolean not null default false,
  unique (name),
  constraint side_forms_name_len_check       check (char_length(name) <= 100),
  constraint side_forms_card_label_len_check check (char_length(card_label) <= 50)
);

create table public.soup_forms (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(btrim(name)) > 0),
  card_label   text not null check (length(btrim(card_label)) > 0),  -- 例: 具あり → 「普通」
  color        text not null default '#FFFFFF' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order   int not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  is_none      boolean not null default false,
  unique (name),
  constraint soup_forms_name_len_check       check (char_length(name) <= 100),
  constraint soup_forms_card_label_len_check check (char_length(card_label) <= 50)
);

-- 食具（はし・スプーンなど）／制限（魚禁・肉禁など。形態とは別に、タグとして付ける）
create table public.utensils (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(btrim(name)) > 0),
  sort_order   int not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (name),
  constraint utensils_name_len_check check (char_length(name) <= 100)
);

create table public.restrictions (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(btrim(name)) > 0),
  sort_order   int not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (name),
  constraint restrictions_name_len_check check (char_length(name) <= 100)
);

-- アレルゲン（卵・乳・小麦など）。利用者（人）に、構造化して付ける（自由記述のメモにしない）。
create table public.allergens (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(btrim(name)) > 0),
  -- 国の区分: mandatory = 特定原材料（表示義務）／ recommended = 特定原材料に準ずるもの（表示推奨）／ custom = 施設で追加
  category     text not null default 'custom' check (category in ('mandatory', 'recommended', 'custom')),
  sort_order   int not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (name),
  constraint allergens_name_len_check check (char_length(name) <= 100)
);

-- updated_at の自動更新
do $$
declare
  t text;
begin
  foreach t in array array[
    'cooking_types', 'portion_sizes', 'staple_portions',
    'side_forms', 'soup_forms', 'utensils', 'restrictions', 'allergens'
  ] loop
    execute format(
      'create trigger %I before update on public.%I
         for each row execute function public.set_updated_at()',
      t || '_set_updated_at', t);
  end loop;
end $$;

-- アクセス権限と RLS
--   読み取り: 有効なユーザー全員
--   書き込み: 調理に関わるマスタ（炊き方・量・提供量・副食・汁物）は 厨房・システム管理者
--             食具・制限・アレルゲンは 介護施設・厨房・システム管理者
--   削除は、誰にも許可しない（is_active = false にする）
do $$
declare
  t text;
begin
  foreach t in array array[
    'cooking_types', 'portion_sizes', 'staple_portions',
    'side_forms', 'soup_forms', 'utensils', 'restrictions', 'allergens'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for select to authenticated
         using (public.is_active_user())',
      t || '_select', t);
  end loop;
end $$;

-- 列ごとの書き込み権限（id は、クライアントから指定／変更できない。is_none も、変更できない）

-- cooking_types の is_rice は、作成後に変更できない（食箋の「量の指定が必要か」が変わってしまうため）
grant insert (name, is_rice, card_label, color, sort_order, is_active) on public.cooking_types to authenticated;

grant update (name, card_label, color, sort_order, is_active)          on public.cooking_types to authenticated;
grant insert (name, card_label, sort_order, is_active) on public.portion_sizes to authenticated;
grant update (name, card_label, sort_order, is_active) on public.portion_sizes to authenticated;

grant insert (cooking_type_id, portion_size_id, grams, water_ml) on public.staple_portions to authenticated;
grant update (grams, water_ml)                                    on public.staple_portions to authenticated;
grant insert (name, card_label, color, sort_order, is_active) on public.side_forms to authenticated;
grant update (name, card_label, color, sort_order, is_active) on public.side_forms to authenticated;
grant insert (name, card_label, color, sort_order, is_active) on public.soup_forms to authenticated;
grant update (name, card_label, color, sort_order, is_active) on public.soup_forms to authenticated;
grant insert (name, sort_order, is_active) on public.utensils     to authenticated;
grant update (name, sort_order, is_active) on public.utensils     to authenticated;
grant insert (name, sort_order, is_active) on public.restrictions to authenticated;
grant update (name, sort_order, is_active) on public.restrictions to authenticated;
grant insert (name, sort_order, is_active) on public.allergens    to authenticated;
grant insert (category) on public.allergens to authenticated;
grant update (name, sort_order, is_active) on public.allergens    to authenticated;
grant update (category) on public.allergens to authenticated;

-- 書き込みのポリシー
do $$
declare
  t text;
  cooking_roles text := 'array[''kitchen'', ''owner'']::public.user_role[]';
  attr_roles    text := 'array[''facility'', ''kitchen'', ''owner'']::public.user_role[]';
  roles         text;
begin
  foreach t in array array[
    'cooking_types', 'portion_sizes', 'staple_portions',
    'side_forms', 'soup_forms', 'utensils', 'restrictions', 'allergens'
  ] loop
    roles := case when t in ('utensils', 'restrictions', 'allergens') then attr_roles else cooking_roles end;

    execute format(
      'create policy %I on public.%I for insert to authenticated
         with check (public.has_role(%s))',
      t || '_insert', t, roles);

    execute format(
      'create policy %I on public.%I for update to authenticated
         using (public.has_role(%s))
         with check (public.has_role(%s))',
      t || '_update', t, roles, roles);
  end loop;
end $$;

-- 提供量（staple_portions）の一括保存。1 つのトランザクションで、まとめて書く。
--   p_entries: [{"staple_id": uuid, "amount_id": uuid, "grams": number | null, "water_ml": number | null}, ...]
--   ・権限: 厨房・システム管理者。上限: 200 件
--   ・grams が null の組は削除（水も、行ごと消える）
--   ・water_ml は、省略・null で未設定。0 < water_ml <= 5000
create function public.save_staple_portions(p_entries jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item          jsonb;
  v_staple_id     uuid;
  v_amount_id     uuid;
  v_grams         numeric;
  v_rounded       numeric(6, 1);
  v_water         numeric;
  v_water_rounded numeric(6, 1);
begin
  if not public.has_role(array['kitchen', 'owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception '提供量の形式が正しくありません' using errcode = '23514';
  end if;
  if jsonb_array_length(p_entries) > 200 then
    raise exception '一度に保存できるのは、200 件までです' using errcode = '23514';
  end if;

  for v_item in select * from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(v_item) <> 'object'
       or nullif(v_item ->> 'staple_id', '') is null
       or nullif(v_item ->> 'amount_id', '') is null then
      raise exception '提供量の形式が正しくありません' using errcode = '23502';
    end if;

    v_staple_id := (v_item ->> 'staple_id')::uuid;
    v_amount_id := (v_item ->> 'amount_id')::uuid;

    if not exists (
      select 1 from public.cooking_types
       where id = v_staple_id
    ) then
      raise exception '炊き方が見つかりません' using errcode = '23503';
    end if;
    if not exists (
      select 1 from public.portion_sizes
       where id = v_amount_id
    ) then
      raise exception '選べないマスタが含まれています（無効、または存在しません）: portion_sizes' using errcode = '23503';
    end if;

    -- 水の量: 省略・null は未設定。値があるときだけ、検証する
    v_water_rounded := null;
    if v_item -> 'water_ml' is not null and jsonb_typeof(v_item -> 'water_ml') <> 'null' then
      if jsonb_typeof(v_item -> 'water_ml') <> 'number' then
        raise exception '水の量は、0 より大きく 5000 以下の数値で指定してください' using errcode = '23514';
      end if;
      v_water := (v_item ->> 'water_ml')::numeric;
      if v_water <= 0 or v_water > 5000 then
        raise exception '水の量は、0 より大きく 5000 以下の数値で指定してください' using errcode = '23514';
      end if;
      v_water_rounded := round(v_water, 1);
      if v_water_rounded <= 0 or v_water_rounded > 5000 then
        raise exception '水の量は、0 より大きく 5000 以下の数値で指定してください' using errcode = '23514';
      end if;
    end if;

    if v_item -> 'grams' is null or jsonb_typeof(v_item -> 'grams') = 'null' then
      delete from public.staple_portions
       where cooking_type_id = v_staple_id
         and portion_size_id = v_amount_id;
    else
      if jsonb_typeof(v_item -> 'grams') <> 'number' then
        raise exception '提供量は、0 より大きく 2000 以下の数値で指定してください' using errcode = '23514';
      end if;

      v_grams := (v_item ->> 'grams')::numeric;
      if v_grams <= 0 or v_grams > 2000 then
        raise exception '提供量は、0 より大きく 2000 以下の数値で指定してください' using errcode = '23514';
      end if;

      v_rounded := round(v_grams, 1);
      if v_rounded <= 0 or v_rounded > 2000 then
        raise exception '提供量は、0 より大きく 2000 以下の数値で指定してください' using errcode = '23514';
      end if;

      insert into public.staple_portions (cooking_type_id, portion_size_id, grams, water_ml)
      values (v_staple_id, v_amount_id, v_rounded, v_water_rounded)
      on conflict (cooking_type_id, portion_size_id)
      do update set grams = excluded.grams, water_ml = excluded.water_ml;
    end if;
  end loop;
end;
$$;

revoke all on function public.save_staple_portions(jsonb) from public, anon;
grant execute on function public.save_staple_portions(jsonb) to authenticated;

-- ============================================================
-- 4. 施設の設定
-- ============================================================

-- ------------------------------------------------------------
-- 施設・厨房の情報と設定（1 行だけ）
--   id は、常に true（2 行目を作れないようにするための印）。
-- ------------------------------------------------------------

create table public.app_settings (
  id                      boolean primary key default true check (id),
  -- 画面（サイドバー・ホーム）に出す名前
  name                    text not null check (length(btrim(name)) > 0),
  facility_name           text,  -- 施設側
  kitchen_name            text,  -- 厨房側
  -- 1 合あたりの米の重さ（g）。炊飯量の「合」の表示（参考）に使う
  grams_per_go            numeric(5, 1) not null default 150 check (grams_per_go > 0),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint app_settings_name_len_check          check (char_length(name) <= 100),
  constraint app_settings_facility_name_len_check check (facility_name is null or char_length(facility_name) <= 100),
  constraint app_settings_kitchen_name_len_check  check (kitchen_name is null or char_length(kitchen_name) <= 100)
);

create trigger app_settings_set_updated_at
  before update on public.app_settings
  for each row execute function public.set_updated_at();
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to authenticated;

grant update (name, facility_name, kitchen_name, grams_per_go)
  on public.app_settings to authenticated;

create policy app_settings_select
  on public.app_settings for select to authenticated
  using (public.is_active_user());

-- 更新できるのは、厨房とシステム管理者（1 合のグラム数のため）。
-- 名前の 3 列は、さらに owner だけ（下のガード）。
create policy app_settings_update
  on public.app_settings for update to authenticated
  using (public.has_role(array['kitchen', 'owner']::public.user_role[]))
  with check (public.has_role(array['kitchen', 'owner']::public.user_role[]));

-- 画面に出す名前・施設名・厨房名を変えられるのは、システム管理者（owner）だけ。
-- （マイグレーション・seed など、authenticated 以外の更新は、止めない）
create function private.app_settings_guard_names()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated'
     and (new.name          is distinct from old.name
       or new.facility_name is distinct from old.facility_name
       or new.kitchen_name  is distinct from old.kitchen_name)
     and not public.has_role(array['owner']::public.user_role[])
  then
    raise exception '名前の設定は、システム管理者だけが変更できます。' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.app_settings_guard_names() from public, anon, authenticated;

create trigger app_settings_guard_names
  before update on public.app_settings
  for each row execute function private.app_settings_guard_names();

-- ------------------------------------------------------------
-- 依頼の締切の設定（段ごとに 1 行）
--   stage 1 = 1 段目（過ぎると past_first）、stage 2 = 2 段目（過ぎると past_second）
--   requests.deadline_status が 2 段の値だけを持つので、stage も 1・2 に限る。
--   段を増やすときは、deadline_status の check と、この check を、あわせて広げる。
--   TypeScript 側の同じ規則: src/lib/dates/deadline.ts の checkRequestDeadline
-- ------------------------------------------------------------

create table public.deadline_rules (
  -- 親は app_settings（1 行だけ。id は常に true）。設定を消すと、締切の設定も、いっしょに消える
  settings_id boolean not null default true
              constraint deadline_rules_settings_id_fkey references public.app_settings (id) on delete cascade,
  stage       smallint not null
              constraint deadline_rules_stage_check check (stage in (1, 2)),
  days_before smallint not null
              constraint deadline_rules_days_before_check check (days_before between 0 and 14),
  hour        smallint not null
              constraint deadline_rules_hour_check check (hour between 0 and 23),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint deadline_rules_pkey primary key (settings_id, stage)
);
comment on table  public.deadline_rules             is '依頼の締切の設定。段ごとに 1 行（縦持ち）。変えられるのは owner だけ';
comment on column public.deadline_rules.settings_id is '親の設定（app_settings。1 行だけなので、常に true）';
comment on column public.deadline_rules.stage       is '締切の段。1 = 1 段目（過ぎると警告 past_first）、2 = 2 段目（過ぎると強い警告 past_second）';
comment on column public.deadline_rules.days_before is '対象日の何日前か（0〜14）。段が上がるほど、小さい';
comment on column public.deadline_rules.hour        is '締切の時刻（日本時間の「時」、0〜23）';
create trigger deadline_rules_set_updated_at
  before update on public.deadline_rules
  for each row execute function public.set_updated_at();

-- 段をまたぐ規則: 段が上がるほど、days_before は小さい（2 段目は、1 段目より、対象日に近い）。
--   行をまたぐので、check ではなく、constraint trigger で見る。
--   1 回の更新で全段を書き換えられるように、コミットのときに検査する（deferred）。
create function private.deadline_rules_check_order()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1
      from public.deadline_rules a
      join public.deadline_rules b on b.settings_id = a.settings_id and b.stage > a.stage
     where b.days_before >= a.days_before
  ) then
    raise exception '締切の日数は、段が上がるほど、小さくしてください（2 段目は、1 段目より小さい）'
      using errcode = '23514', constraint = 'deadline_rules_order_check';
  end if;
  return null;
end;
$$;

revoke all on function private.deadline_rules_check_order() from public, anon, authenticated;

create constraint trigger deadline_rules_order_check
  after insert or update on public.deadline_rules
  deferrable initially deferred
  for each row execute function private.deadline_rules_check_order();
alter table public.deadline_rules enable row level security;
revoke all on public.deadline_rules from anon, authenticated;
grant select on public.deadline_rules to authenticated;
grant update (days_before, hour) on public.deadline_rules to authenticated;
create policy deadline_rules_select
  on public.deadline_rules for select to authenticated
  using (public.is_active_user());
create policy deadline_rules_update
  on public.deadline_rules for update to authenticated
  using (public.has_role(array['owner']::public.user_role[]))
  with check (public.has_role(array['owner']::public.user_role[]));

-- 締切の設定（1 段目の日数・2 段目の日数・時刻）を、1 回で保存する。
--   1 つのトランザクションで全段を書くので、途中の状態で、段の順序の検査に落ちない。
--   security invoker（既定）なので、RLS が効く。owner 以外は、はじめに断る。
--   注意: WHERE の無い UPDATE / DELETE は、API 経由では拒否される（pg-safeupdate）。1 行の設定でも、WHERE を書く。
create function public.update_deadline_rules(
  p_days_first  smallint,
  p_days_second smallint,
  p_hour        smallint
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.has_role(array['owner']::public.user_role[]) then
    raise exception '締切の設定は、システム管理者だけが変更できます。' using errcode = '42501';
  end if;
  update public.deadline_rules
     set days_before = case stage when 1 then p_days_first else p_days_second end,
         hour        = p_hour
   where settings_id;
end;
$$;

revoke all on function public.update_deadline_rules(smallint, smallint, smallint) from public, anon;
grant execute on function public.update_deadline_rules(smallint, smallint, smallint) to authenticated;

-- ------------------------------------------------------------
-- 食事の提供時刻の設定（食事ごとに 1 行）
--   変えられるのは、owner だけ（更新ポリシーが owner だけ）。
--   TypeScript 側の同じ規則: src/lib/meals/serve-times.ts
-- ------------------------------------------------------------

create table public.meal_serve_times (
  -- 親は app_settings（1 行だけ。id は常に true）。設定を消すと、提供時刻も、いっしょに消える
  settings_id boolean not null default true
              constraint meal_serve_times_settings_id_fkey references public.app_settings (id) on delete cascade,
  meal        public.meal_slot not null,
  serve_time  time not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint meal_serve_times_pkey primary key (settings_id, meal)
);
comment on table  public.meal_serve_times            is '食事の提供時刻の設定。食事（朝・昼・夕）ごとに 1 行（縦持ち）。変えられるのは owner だけ';
comment on column public.meal_serve_times.settings_id is '親の設定（app_settings。1 行だけなので、常に true）';
comment on column public.meal_serve_times.meal       is '食事（asa = 朝、hiru = 昼、yoru = 夕）';
comment on column public.meal_serve_times.serve_time is '提供時刻（日本時間）。朝 < 昼 < 夕';
create trigger meal_serve_times_set_updated_at
  before update on public.meal_serve_times
  for each row execute function public.set_updated_at();

-- 食事をまたぐ規則: 朝 < 昼 < 夕。行をまたぐので、check ではなく、constraint trigger で見る。
--   1 回の更新で全食を書き換えられるように、コミットのときに検査する（deferred）。
--   meal_slot の宣言の順（朝・昼・夕）が、時刻の順になっていること、で見る。
create function private.meal_serve_times_check_order()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1
      from public.meal_serve_times a
      join public.meal_serve_times b on b.settings_id = a.settings_id and b.meal > a.meal
     where b.serve_time <= a.serve_time
  ) then
    raise exception '提供時刻は、朝 → 昼 → 夕の順に、遅くなるようにしてください'
      using errcode = '23514', constraint = 'meal_serve_times_order_check';
  end if;
  return null;
end;
$$;

revoke all on function private.meal_serve_times_check_order() from public, anon, authenticated;

create constraint trigger meal_serve_times_order_check
  after insert or update on public.meal_serve_times
  deferrable initially deferred
  for each row execute function private.meal_serve_times_check_order();
alter table public.meal_serve_times enable row level security;
revoke all on public.meal_serve_times from anon, authenticated;
grant select on public.meal_serve_times to authenticated;
grant update (serve_time) on public.meal_serve_times to authenticated;
create policy meal_serve_times_select
  on public.meal_serve_times for select to authenticated
  using (public.is_active_user());
create policy meal_serve_times_update
  on public.meal_serve_times for update to authenticated
  using (public.has_role(array['owner']::public.user_role[]))
  with check (public.has_role(array['owner']::public.user_role[]));

-- 提供時刻（朝・昼・夕）を、1 回で保存する。
--   1 つのトランザクションで全食を書くので、途中の状態で、順序の検査に落ちない。
--   security invoker（既定）なので、RLS が効く。owner 以外は、はじめに断る。
create function public.update_serve_times(p_asa time, p_hiru time, p_yoru time)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.has_role(array['owner']::public.user_role[]) then
    raise exception '食事の提供時刻は、システム管理者だけが変更できます。' using errcode = '42501';
  end if;
  update public.meal_serve_times
     set serve_time = case meal when 'asa' then p_asa when 'hiru' then p_hiru else p_yoru end
   where settings_id;
end;
$$;

revoke all on function public.update_serve_times(time, time, time) from public, anon;
grant execute on function public.update_serve_times(time, time, time) to authenticated;

-- 食事の提供時刻（設定の行がなければ、既定値）
--   内部の入所（private.admit_resident: テスト用）は、食事を直接渡す。
--   そのときの入所・退所の時刻は、その食事の提供時刻で補う。
--   利用者の画面から届く依頼は、insert_request が、時刻を必須にして、食事を時刻から決める。
create function private.serve_time_of(p_meal public.meal_slot)
returns time
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select serve_time from public.meal_serve_times where meal = p_meal),
    case p_meal when 'asa' then time '07:30' when 'hiru' then time '12:00' else time '18:00' end)
$$;

revoke all on function private.serve_time_of(public.meal_slot) from public, anon, authenticated;

-- ------------------------------------------------------------
-- Slack 通知の設定（Incoming Webhook の URL）
--   Webhook の URL は、知っていれば誰でも、そのチャンネルへ投稿できる秘密。
--   ・app_settings には、入れない（有効なユーザー全員が読める。変更前後が、操作ログにも丸ごと残る）。
--   ・専用のテーブルに入れ、ログイン中のユーザー（authenticated）にも、テーブルの権限を与えない。
--   ・システム管理者は、下の関数だけで、設定・解除・状態の確認ができる（URL は、返さない）。
--   ・通知を送るサーバーだけが、サービスロールで、このテーブルを読む（src/lib/slack/webhook.ts）。
--   ・操作ログ（audit_logs）には、「設定した・解除した」だけを残す（URL は、残さない）。
-- ------------------------------------------------------------

create table public.slack_settings (
  id          boolean primary key default true check (id),  -- 1 行だけ
  webhook_url text not null
              check (char_length(webhook_url) <= 500
                     and webhook_url ~ '^https://hooks\.slack\.com/(services|workflows|triggers)/[A-Za-z0-9/_-]+$'),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id) on delete set null
);
comment on table public.slack_settings is 'Slack の Webhook URL（秘密）。authenticated には、権限なし。サーバー（サービスロール）と、下の関数だけが触る';
alter table public.slack_settings enable row level security;
revoke all on public.slack_settings from public, anon, authenticated;

-- 設定する（システム管理者だけ）。空なら、解除する
create function public.set_slack_webhook(p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := nullif(btrim(p_url), '');
begin
  if not public.has_role(array['owner']::public.user_role[]) then
    raise exception 'Slack の設定は、システム管理者だけが変更できます。' using errcode = '42501';
  end if;

  if v_url is null then
    delete from public.slack_settings where id;
    return;
  end if;

  insert into public.slack_settings (id, webhook_url, updated_at, updated_by)
  values (true, v_url, now(), auth.uid())
  on conflict (id) do update
    set webhook_url = excluded.webhook_url, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
end;
$$;

revoke all on function public.set_slack_webhook(text) from public, anon;
grant execute on function public.set_slack_webhook(text) to authenticated;

-- 状態の確認（システム管理者だけ）。URL そのものは返さない（末尾 4 文字だけ）
create function public.get_slack_webhook_status()
returns table (configured boolean, last4 text, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_role(array['owner']::public.user_role[]) then
    raise exception 'Slack の設定は、システム管理者だけが見られます。' using errcode = '42501';
  end if;

  return query
    select true, right(s.webhook_url, 4), s.updated_at from public.slack_settings s;
  if not found then
    return query select false, null::text, null::timestamptz;
  end if;
end;
$$;

revoke all on function public.get_slack_webhook_status() from public, anon;
grant execute on function public.get_slack_webhook_status() to authenticated;

-- ============================================================
-- 5. アカウント・初回設定
-- ============================================================

--   ・誰がどのロールか、有効か無効かは、profiles が持つ。クライアントからは、直接変更できない。
--   ・変更できるのは、システム管理者（owner）だけが呼べる、次の DB 関数だけ。権限・
--     「自分自身」「最後のシステム管理者」の保護は、すべて DB の中で行う（アプリの確認に頼らない）。
--   ・Supabase の認証（ユーザーの作成・パスワード・ログイン停止）は、アプリのサーバー側だけが、強い権限の鍵で行う。
--     その前後で、ここの関数が、権限を確認する。
--   ・変更は、監査ログ（audit_logs）に、誰が・いつ・何をしたかが残る。

-- 内部: 最後のシステム管理者を、残す
create function private.assert_other_owner_remains(p_excluding uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- 同時に、2 人のシステム管理者が、お互いを外す競合を防ぐため、行を固定してから数える
  perform 1 from public.profiles
   where role = 'owner' and is_active
   for update;

  if not exists (
    select 1 from public.profiles
     where role = 'owner' and is_active and id <> p_excluding
  ) then
    raise exception '最後のシステム管理者は、変更できません（先に、別のシステム管理者を作ってください）' using errcode = '23514';
  end if;
end;
$$;

revoke all on function private.assert_other_owner_remains(uuid) from public, anon, authenticated;

-- アカウントの一覧（システム管理者のみ。メールアドレスと最終ログインつき）
create function public.list_accounts()
returns table (
  id              uuid,
  email           text,
  display_name    text,
  role            public.user_role,
  is_active       boolean,
  created_at      timestamptz,
  last_sign_in_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, u.email::text, p.display_name, p.role, p.is_active, p.created_at, u.last_sign_in_at
    from public.profiles p
    join auth.users u on u.id = p.id
   where public.has_role(array['owner']::public.user_role[])
   order by p.is_active desc, p.role, p.display_name, p.created_at
$$;

revoke all on function public.list_accounts() from public, anon;
grant execute on function public.list_accounts() to authenticated;

-- アカウントの追加: 認証側で作ったばかりのユーザーに、プロファイル（ロール・表示名）を付ける
--   ・作成から 10 分以内で、まだプロファイルのないユーザーだけ（他人のユーザー ID を、後から取り込めない）。
create function public.create_account_profile(
  p_user_id      uuid,
  p_display_name text,
  p_role         public.user_role
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role(array['owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;
  if p_display_name is null or length(btrim(p_display_name)) = 0 then
    raise exception '表示名を入力してください' using errcode = '23514';
  end if;
  if char_length(btrim(p_display_name)) > 100 then
    raise exception '表示名が長すぎます（100 文字までです）' using errcode = '23514';
  end if;
  if p_role is null then
    raise exception 'ロールを選んでください' using errcode = '23502';
  end if;
  if not exists (
    select 1 from auth.users where id = p_user_id and created_at > now() - interval '10 minutes'
  ) then
    raise exception '対象のユーザーが見つかりません' using errcode = 'P0002';
  end if;

  insert into public.profiles (id, display_name, role)
  values (p_user_id, btrim(p_display_name), p_role);
end;
$$;

revoke all on function public.create_account_profile(uuid, text, public.user_role) from public, anon;
grant execute on function public.create_account_profile(uuid, text, public.user_role) to authenticated;

-- ロールの変更（自分自身は、変更できない。最後のシステム管理者は、外せない）
create function public.set_account_role(p_user_id uuid, p_role public.user_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target public.profiles;
begin
  if not public.has_role(array['owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;
  if p_role is null then
    raise exception 'ロールを選んでください' using errcode = '23502';
  end if;

  select * into v_target from public.profiles where id = p_user_id;
  if not found then
    raise exception '対象のアカウントが見つかりません' using errcode = 'P0002';
  end if;
  if p_user_id = auth.uid() then
    raise exception '自分自身のロールは、変更できません' using errcode = '23514';
  end if;

  if v_target.role = 'owner' and v_target.is_active and p_role <> 'owner' then
    perform private.assert_other_owner_remains(p_user_id);
  end if;

  update public.profiles set role = p_role where id = p_user_id;
end;
$$;

revoke all on function public.set_account_role(uuid, public.user_role) from public, anon;
grant execute on function public.set_account_role(uuid, public.user_role) to authenticated;

-- 有効・無効の切り替え（無効にすると、データが見えなくなる。自分自身は、無効にできない）
create function public.set_account_active(p_user_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target public.profiles;
begin
  if not public.has_role(array['owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;
  if p_active is null then
    raise exception '有効・無効を指定してください' using errcode = '23502';
  end if;

  select * into v_target from public.profiles where id = p_user_id;
  if not found then
    raise exception '対象のアカウントが見つかりません' using errcode = 'P0002';
  end if;
  if p_user_id = auth.uid() and not p_active then
    raise exception '自分自身は、無効にできません' using errcode = '23514';
  end if;

  if not p_active and v_target.role = 'owner' and v_target.is_active then
    perform private.assert_other_owner_remains(p_user_id);
  end if;

  update public.profiles set is_active = p_active where id = p_user_id;
end;
$$;

revoke all on function public.set_account_active(uuid, boolean) from public, anon;
grant execute on function public.set_account_active(uuid, boolean) to authenticated;

-- パスワードの再発行の記録（認証側の変更は、アプリのサーバーが行う。ここは、権限の確認と、監査ログへの記録）
--   パスワードそのものは、どこにも記録しない。
create function public.record_password_reset(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role(array['owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception '対象のアカウントが見つかりません' using errcode = 'P0002';
  end if;

  insert into public.audit_logs (table_name, record_id, action, actor_id, new_data)
  values ('auth.users', p_user_id, 'UPDATE', auth.uid(), jsonb_build_object('event', 'password_reset'));
end;
$$;

revoke all on function public.record_password_reset(uuid) from public, anon;
grant execute on function public.record_password_reset(uuid) to authenticated;

-- 初回設定が、まだ必要か（プロファイルが、1 件も無い）。ログイン画面が、設定画面へ案内するために使う。
-- 返すのは、真偽だけ（誰でも呼べる）。
create function public.is_setup_needed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.profiles)
$$;

revoke all on function public.is_setup_needed() from public;
grant execute on function public.is_setup_needed() to anon, authenticated, service_role;

-- 最初の管理者（owner）を作り、画面に出す名前・施設名・厨房名を設定する。
--   ・呼べるのは、アプリのサーバー（service_role）だけ。
--   ・すでに、プロファイルがあれば、何もしない（2 回目以降は、拒否する）。
--   ・同時に 2 つ呼ばれても、1 つだけ成功するよう、直列化する。
--   ・認証側のユーザーは、作成から 10 分以内のものだけ（他人のユーザー ID を、後から取り込めない）。
create function public.setup_first_owner(
  p_user_id       uuid,
  p_display_name  text,
  p_name          text,
  p_facility_name text,
  p_kitchen_name  text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('setup_first_owner'));

  if not public.is_setup_needed() then
    raise exception '初期設定は、すでに済んでいます' using errcode = '23514';
  end if;
  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception '表示名を入力してください' using errcode = '23514';
  end if;
  if p_display_name is null or length(btrim(p_display_name)) = 0 then
    raise exception '管理者の表示名を入力してください' using errcode = '23514';
  end if;
  if not exists (
    select 1 from auth.users where id = p_user_id and created_at > now() - interval '10 minutes'
  ) then
    raise exception '対象のユーザーが見つかりません' using errcode = 'P0002';
  end if;

  update public.app_settings
     set name          = btrim(p_name),
         facility_name = nullif(btrim(p_facility_name), ''),
         kitchen_name  = nullif(btrim(p_kitchen_name), '')
   where id;

  insert into public.profiles (id, display_name, role, is_active)
  values (p_user_id, btrim(p_display_name), 'owner', true);
end;
$$;

revoke all on function public.setup_first_owner(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.setup_first_owner(uuid, text, text, text, text) to service_role;

-- ============================================================
-- 6. 利用者・職員
-- ============================================================

-- ------------------------------------------------------------
-- 利用者
--   ・氏名は、姓と名で持つ。name と furigana は、姓・名から作る列（読み取り専用）。
--     名が空のときは、姓だけを、氏名にする（登録の画面では、姓も名も、必ず入力する）。
--   ・生年月日は、新しい利用者の登録で必須（年齢は、生年月日から求める）。
--   ・アレルギーは「人」に付く情報（基本食箋の版には付けない。食箋が変わっても、引き継ぎ漏れで消えないように）。
--     厨房は、レトルト食品を 2〜3 日前に発注するため、「いま、この人は何を食べられないか」を、人単位で把握する。
-- ------------------------------------------------------------

create table public.residents (
  id              uuid primary key default gen_random_uuid(),
  floor           integer,
  room            integer,
  allergy_status  public.allergy_status not null,  -- 未確認 / なし / あり（明示的に選ぶ）
  allergy_note    text,                            -- 補足（例: 加熱すれば可）。アレルゲン自体は、中間テーブルで持つ
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  family_name     text not null,
  given_name      text not null,
  family_furigana text,
  given_furigana  text,
  birth_date      date,
  name            text generated always as (
                    case when given_name = '' then family_name else family_name || ' ' || given_name end
                  ) stored not null,
  furigana        text generated always as (
                    nullif(btrim(coalesce(family_furigana, '') || ' ' || coalesce(given_furigana, '')), '')
                  ) stored,
  updated_by      uuid references public.profiles (id) on delete set null,
  -- 検食の行（1 行だけ）。普通の利用者と同じに、食箋を持ち、食数・食札・配膳一覧に出る
  is_tasting      boolean not null default false,
  constraint residents_family_name_check         check (length(btrim(family_name)) > 0),
  constraint residents_birth_date_check          check (birth_date is null or birth_date >= date '1900-01-01'),
  constraint residents_family_name_len_check     check (char_length(family_name) <= 100),
  constraint residents_given_name_len_check      check (char_length(given_name) <= 100),
  constraint residents_family_furigana_len_check check (family_furigana is null or char_length(family_furigana) <= 100),
  constraint residents_given_furigana_len_check  check (given_furigana is null or char_length(given_furigana) <= 100),
  constraint residents_allergy_note_len_check    check (allergy_note is null or char_length(allergy_note) <= 1000),
  -- マイナス値・0・桁あふれは、DB でも拒否する（画面とサーバーの検証をすり抜けても、入らない）
  constraint residents_floor_range_check         check (floor is null or floor between 1 and 99),
  constraint residents_room_range_check          check (room  is null or room  between 1 and 99999)
);

comment on column public.residents.floor is
  '階（1〜99）。食数・炊飯量の集計では使わない。一覧の並び順と、おやつの階ごとの内訳に使う。未設定は null';
comment on column public.residents.room is
  '部屋番号（1〜99999）。食札・一覧の並び順（部屋順）に使う。未設定は null';
comment on column public.residents.is_tasting is '検食の行（入所者数には数えない。食数・炊飯量・食札・配膳一覧には、ほかの利用者と同じに数える。検食など）';
create index residents_room_idx on public.residents (room);
create trigger residents_set_updated_at
  before update on public.residents
  for each row execute function public.set_updated_at();

-- auth.uid() が存在する更新時に updated_by を自動設定する（クライアントからの詐称を防ぐ）
create function private.set_updated_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is not null then
    new.updated_by := v_uid;
  end if;
  return new;
end;
$$;

revoke all on function private.set_updated_by() from public, anon, authenticated;

create trigger residents_set_updated_by
  before update on public.residents
  for each row execute function private.set_updated_by();

-- 生年月日が、未来の日付になっていないこと（日本時間の今日まで）
create function private.residents_check_birth()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.birth_date is not null and new.birth_date > (now() at time zone 'Asia/Tokyo')::date then
    raise exception '生年月日が、未来の日付になっています' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger residents_check_birth
  before insert or update of birth_date on public.residents
  for each row execute function private.residents_check_birth();

-- 利用者のアレルゲン（中間テーブル）
create table public.resident_allergens (
  resident_id  uuid not null references public.residents (id) on delete cascade,
  allergen_id  uuid not null references public.allergens (id),
  primary key (resident_id, allergen_id)
);

create index resident_allergens_allergen_idx on public.resident_allergens (allergen_id);

-- アクセス権限と RLS
--   読み取り: 有効なユーザー全員（厨房も、アレルギー情報を見られる必要がある）
--   書き込み: 関数経由のみ。ただし、利用者の氏名・部屋などは、介護施設・システム管理者が直接変更できる。

do $$
declare
  t text;
begin
  foreach t in array array['residents', 'resident_allergens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.is_active_user())',
      t || '_select', t);
  end loop;
end $$;

-- 利用者の基本情報を、直接変更できる列（介護施設・システム管理者。行の絞り込みは RLS）
grant update (family_name, given_name, family_furigana, given_furigana, birth_date, floor, room, is_tasting)
  on public.residents to authenticated;

create policy residents_update
  on public.residents for update to authenticated
  using (public.has_role(array['facility', 'owner']::public.user_role[]))
  with check (public.has_role(array['facility', 'owner']::public.user_role[]));

-- 指定したマスタが、すべて「使える（有効な）」ものか確認する
create function private.require_active(p_table text, p_ids uuid[])
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_wanted int;
  v_found  int;
begin
  select count(distinct x) into v_wanted from unnest(p_ids) as x where x is not null;
  if v_wanted = 0 then
    return;
  end if;
  execute format(
    'select count(*) from public.%I where is_active and id = any($1)',
    p_table)
    into v_found using p_ids;
  if v_found <> v_wanted then
    raise exception '選べないマスタが含まれています（無効、または存在しません）: %', p_table
      using errcode = '23503';
  end if;
end;
$$;

revoke all on function private.require_active(text, uuid[]) from public, anon, authenticated;

-- アレルギーの入力を検証する。
--   ・確認状況（未確認・なし・あり）は、必ず明示する（未入力のまま登録させない）
--   ・「あり」のときだけ、アレルゲンを 1 つ以上選べる
--   ・選べるのは、有効なアレルゲンだけ
create function private.validate_allergy(
  p_status    public.allergy_status,
  p_ids       uuid[]
)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_status is null then
    raise exception 'アレルギーの確認状況（未確認・なし・あり）を選んでください' using errcode = '23502';
  end if;
  if p_status = 'present' and cardinality(p_ids) = 0 then
    raise exception 'アレルギーが「あり」のときは、アレルゲンを 1 つ以上選んでください' using errcode = '23514';
  end if;
  if p_status <> 'present' and cardinality(p_ids) > 0 then
    raise exception 'アレルゲンを選べるのは、アレルギーが「あり」のときだけです' using errcode = '23514';
  end if;
  perform private.require_active('allergens', p_ids);
end;
$$;

revoke all on function private.validate_allergy(public.allergy_status, uuid[]) from public, anon, authenticated;

-- アレルギーの反映（利用者のアレルギーを、置き換える）
--   allergy: {"status": "unconfirmed"|"none"|"present", "allergen_ids": [...], "note": "..."}
create function private.apply_allergy(p_resident uuid, p_allergy jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_status    public.allergy_status := nullif(p_allergy ->> 'status', '')::public.allergy_status;
  v_allergens uuid[] := array(select jsonb_array_elements_text(coalesce(p_allergy -> 'allergen_ids', '[]'::jsonb))::uuid);
begin
  perform private.validate_allergy(v_status, v_allergens);

  update public.residents
     set allergy_status = v_status,
         allergy_note   = case when v_status = 'present' then nullif(btrim(p_allergy ->> 'note'), '') end
   where id = p_resident;

  delete from public.resident_allergens where resident_id = p_resident;

  insert into public.resident_allergens (resident_id, allergen_id)
  select p_resident, x from unnest(v_allergens) as x;
end;
$$;

revoke all on function private.apply_allergy(uuid, jsonb) from public, anon, authenticated;

-- アレルギーの、現在の状態（変更の前後の記録用）
create function private.allergy_snapshot(p_resident uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'status', r.allergy_status,
    'allergen_ids', coalesce(
      (select jsonb_agg(a.allergen_id order by a.allergen_id) from public.resident_allergens a where a.resident_id = r.id),
      '[]'::jsonb),
    'note', r.allergy_note)
  from public.residents r
  where r.id = p_resident
$$;

revoke all on function private.allergy_snapshot(uuid) from public, anon, authenticated;

-- 変更の向き: 消した・「あり」でなくなった = removed（危険な向き）、足した = added、それ以外 = changed
create function private.allergy_direction(p_before jsonb, p_after jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_b uuid[] := array(select jsonb_array_elements_text(coalesce(p_before -> 'allergen_ids', '[]'::jsonb))::uuid);
  v_a uuid[] := array(select jsonb_array_elements_text(coalesce(p_after  -> 'allergen_ids', '[]'::jsonb))::uuid);
  v_bs text := p_before ->> 'status';
  v_as text := p_after  ->> 'status';
begin
  if p_before is null then
    return 'initial';
  end if;
  if (v_bs = 'present' and v_as <> 'present') or exists (select 1 from unnest(v_b) x where x <> all (v_a)) then
    return 'removed';
  end if;
  if (v_bs <> 'present' and v_as = 'present') or exists (select 1 from unnest(v_a) x where x <> all (v_b)) then
    return 'added';
  end if;
  return 'changed';
end;
$$;

revoke all on function private.allergy_direction(jsonb, jsonb) from public, anon, authenticated;

-- ------------------------------------------------------------
-- 職員マスタ（介護施設の職員）。依頼元として使う
--   ・現場の職員には、アカウントを作らない。事務が代理入力するとき、「誰からの依頼か」を、職員マスタから選ぶ。
--   ・職員を、削除はできない（退職などは、is_active = false にする）。無効の職員は、新しい依頼の依頼元には、選べない。
--   ・読み取り: 有効なユーザー全員（厨房も、誰からの依頼かを見る）。書き込み: 介護施設・システム管理者。
-- ------------------------------------------------------------

create table public.staff (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(btrim(name)) > 0),
  sort_order   int not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (name),
  constraint staff_name_len_check check (char_length(name) <= 100)
);

create trigger staff_set_updated_at
  before update on public.staff
  for each row execute function public.set_updated_at();
alter table public.staff enable row level security;
revoke all on public.staff from anon, authenticated;
grant select on public.staff to authenticated;
grant insert (name, sort_order, is_active) on public.staff to authenticated;
grant update (name, sort_order, is_active) on public.staff to authenticated;
create policy staff_select on public.staff for select to authenticated
  using (public.is_active_user());
create policy staff_insert on public.staff for insert to authenticated
  with check (public.has_role(array['facility', 'owner']::public.user_role[]));
create policy staff_update on public.staff for update to authenticated
  using (public.has_role(array['facility', 'owner']::public.user_role[]))
  with check (public.has_role(array['facility', 'owner']::public.user_role[]));

-- 依頼元の確認（内部）: 有効な職員であること
create function private.require_staff(p_staff uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_staff is null then
    raise exception '依頼元の職員を選んでください' using errcode = '23502';
  end if;
  if not exists (
    select 1 from public.staff where id = p_staff and is_active
  ) then
    raise exception '選べない職員です（無効になった、または存在しません）' using errcode = '23503';
  end if;
end;
$$;

revoke all on function private.require_staff(uuid) from public, anon, authenticated;

-- ============================================================
-- 7. 食事の計画（入所期間・基本食箋・期間限定の変更・欠食・おやつ）
-- ============================================================

-- 日次の行を作り置きせず、次の順で「計算」する。食数・炊飯量・食札・実績は、すべて同じ結果を使う。
--   1. 入所期間に含まれなければ、対象外（食数に入れない）
--   2. 基本食箋（版）: その食事の時点で、始まっている一番新しい版
--      期間限定の変更があれば、その期間は、紐づく食箋を、基本食箋の代わりに使う
--   3. その版の、食事ごとの上書き（朝だけパン など）
--   4. 提供しない食事・欠食（期間を含む。終了未定も、そのまま続く）
--
-- 期間限定の変更と欠食（meal_exceptions）は、クライアントから直接作れない。
-- 「依頼 → 承認」の関数だけが、追加する。

-- ------------------------------------------------------------
-- 依頼（申請）のテーブル
--   食事の計画の各テーブルが「どの依頼から来た行か」を参照するので、先に作る。
--   依頼の関数は、「8. 依頼・承認」にある。
-- ------------------------------------------------------------

create table public.requests (
  id                    uuid primary key default gen_random_uuid(),
  resident_id           uuid not null references public.residents (id) on delete cascade,
  kind                  public.request_kind not null,
  status                public.request_status not null default 'pending',
  start_date            date,
  start_meal            public.meal_slot,
  end_date              date,
  end_meal              public.meal_slot,
  payload               jsonb not null default '{}'::jsonb,  -- 種類ごとの内容（承認のときに、反映される）
  memo                  text,                                 -- 厨房への伝言
  deadline_status       text not null default 'normal'
                        check (deadline_status in ('normal', 'past_first', 'past_second')),
  created_by            uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at            timestamptz not null default now(),
  reviewed_by           uuid references public.profiles (id) on delete set null,
  reviewed_at           timestamptz,
  review_note           text,                                 -- 否認の理由
  withdrawn_at          timestamptz,
  requested_by_staff_id uuid constraint requests_requested_by_staff_fkey references public.staff (id),
  auto_applied          boolean not null default false,       -- 承認なしで、作成と同時に反映した
  withdrawn_reason      text,                                 -- 取り下げの理由（退所による自動の取り下げなど）
  constraint requests_start_pair check ((start_date is null) = (start_meal is null)),
  constraint requests_end_pair   check ((end_date is null) = (end_meal is null)),
  constraint requests_memo_len_check             check (memo is null or char_length(memo) <= 1000),
  constraint requests_review_note_len_check      check (review_note is null or char_length(review_note) <= 1000),
  constraint requests_withdrawn_reason_len_check check (withdrawn_reason is null or char_length(withdrawn_reason) <= 1000)
);

create index requests_status_idx on public.requests (status, created_at desc);
create index requests_resident_idx on public.requests (resident_id, created_at desc);
alter table public.requests enable row level security;
revoke all on public.requests from anon, authenticated;
grant select on public.requests to authenticated;
create policy requests_select
  on public.requests for select to authenticated
  using (public.is_active_user());

-- ------------------------------------------------------------
-- 入所期間（同じ利用者の期間は、重ならない）
-- ------------------------------------------------------------

create table public.residency_periods (
  id           uuid primary key default gen_random_uuid(),
  resident_id  uuid not null references public.residents (id) on delete cascade,
  start_date   date not null,
  start_meal   public.meal_slot not null default 'asa',
  end_date     date,                       -- NULL = 入所中（継続）
  end_meal     public.meal_slot,
  period       int8range generated always as (
                 int8range(
                   public.meal_slot_index(start_date, start_meal),
                   case when end_date is null then null
                        else public.meal_slot_index(end_date, end_meal) end,
                   '[]')
               ) stored,
  created_at   timestamptz not null default now(),
  request_id   uuid references public.requests (id) on delete set null,
  start_time   time not null,
  end_time     time,
  constraint residency_periods_end_pair check ((end_date is null) = (end_meal is null)),
  constraint residency_periods_no_overlap
    exclude using gist (resident_id with =, period with &&),
  constraint residency_periods_end_time_check check ((end_date is null) = (end_time is null))
);

create index residency_periods_resident_idx on public.residency_periods (resident_id);
comment on column public.residency_periods.start_time is '入所の時刻（日本時間）。最初の食事は、ここから決まる（start_meal）';
comment on column public.residency_periods.end_time   is '退所の時刻（日本時間）。最後の食事は、ここから決まる（end_meal）。NULL = 入所中';
comment on constraint residency_periods_end_pair on public.residency_periods is
  'end_date と end_meal は、両方あるか、両方ない。食数計算の正は start_meal / end_meal（period は、そこから導出）。start_time / end_time は、実際の入退所時刻で、表示用。';

-- 時刻が空のまま入る行（食事だけを渡す内部の経路・テスト）は、その食事の提供時刻で補う。
-- 利用者の画面から届く入所・退所は、insert_request が、時刻を必須にして、食事を時刻から決める。
create function private.residency_periods_fill_times()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.start_time is null then
    new.start_time := private.serve_time_of(new.start_meal);
  end if;
  if new.end_date is not null and new.end_time is null then
    new.end_time := private.serve_time_of(new.end_meal);
  end if;
  return new;
end;
$$;

revoke all on function private.residency_periods_fill_times() from public, anon, authenticated;

create trigger residency_periods_fill_times
  before insert or update on public.residency_periods
  for each row execute function private.residency_periods_fill_times();

-- ------------------------------------------------------------
-- 期間限定の変更・欠食
--   期間限定の変更の内容は、期間に紐づく食箋（diet_profiles.exception_id）に持つ。欠食は、内容を持たない。
-- ------------------------------------------------------------

create table public.meal_exceptions (
  id                      uuid primary key default gen_random_uuid(),
  resident_id             uuid not null references public.residents (id) on delete cascade,
  kind                    public.exception_kind not null,
  start_date              date not null,
  start_meal              public.meal_slot not null default 'asa',
  end_date                date,                       -- NULL = 終了未定（このまま続く）
  end_meal                public.meal_slot,
  period                  int8range generated always as (
                            int8range(
                              public.meal_slot_index(start_date, start_meal),
                              case when end_date is null then null
                                   else public.meal_slot_index(end_date, end_meal) end,
                              '[]')
                          ) stored,
  created_by              uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at              timestamptz not null default now(),
  request_id              uuid references public.requests (id) on delete set null,
  constraint meal_exceptions_end_pair check ((end_date is null) = (end_meal is null))
);

create index meal_exceptions_resident_idx on public.meal_exceptions (resident_id, kind);

-- ------------------------------------------------------------
-- 基本食箋（版管理）。更新はせず、新しい版を足す
--   exception_id が NULL の行 = 基本食箋の版。
--   NULL でない行 = 期間限定の食箋（その期間は、基本食箋の代わりに使う。終わると、基本食箋に戻る）。
-- ------------------------------------------------------------

create table public.diet_profiles (
  id                      uuid primary key default gen_random_uuid(),
  resident_id             uuid not null references public.residents (id) on delete cascade,
  valid_from              date not null,
  valid_from_meal         public.meal_slot not null default 'asa',
  valid_from_slot         bigint generated always as (
                            public.meal_slot_index(valid_from, valid_from_meal)
                          ) stored,
  staple_cooking_type_id  uuid not null references public.cooking_types (id),
  staple_portion_size_id  uuid references public.portion_sizes (id),  -- 米を使わない主食（洋食セット等）は NULL
  side_form_id            uuid not null references public.side_forms (id),
  soup_form_id            uuid not null references public.soup_forms (id),
  card_note               text,            -- 食札に載せる特記事項（赤字の 1 行）
  created_by              uuid references public.profiles (id) on delete set null
                          default auth.uid(),
  created_at              timestamptz not null default now(),
  request_id              uuid references public.requests (id) on delete set null,
  exception_id            uuid references public.meal_exceptions (id) on delete cascade,
  constraint diet_profiles_card_note_len_check check (card_note is null or char_length(card_note) <= 1000)
);

create index diet_profiles_resident_idx on public.diet_profiles (resident_id, valid_from_slot desc);
create index diet_profiles_exception_idx on public.diet_profiles (exception_id) where exception_id is not null;

-- 同じ食事から始まる版は、基本食箋の中だけで、1 つにする（期間限定の食箋は、重なってよい）
create unique index diet_profiles_resident_version_key
  on public.diet_profiles (resident_id, valid_from_slot) where exception_id is null;

-- 食具・制限（多対多）
create table public.diet_profile_utensils (
  diet_profile_id uuid not null references public.diet_profiles (id) on delete cascade,
  utensil_id      uuid not null references public.utensils (id),
  primary key (diet_profile_id, utensil_id)
);

create table public.diet_profile_restrictions (
  diet_profile_id uuid not null references public.diet_profiles (id) on delete cascade,
  restriction_id  uuid not null references public.restrictions (id),
  primary key (diet_profile_id, restriction_id)
);

-- 食事ごとの上書き（共通と違う部分だけ。NULL の項目は、共通と同じ）
create table public.diet_profile_meals (
  id                      uuid primary key default gen_random_uuid(),
  diet_profile_id         uuid not null references public.diet_profiles (id) on delete cascade,
  meal                    public.meal_slot not null,
  staple_cooking_type_id  uuid references public.cooking_types (id),
  staple_portion_size_id  uuid references public.portion_sizes (id),
  side_form_id            uuid references public.side_forms (id),
  soup_form_id            uuid references public.soup_forms (id),
  unique (diet_profile_id, meal),
  constraint diet_profile_meals_has_form
    check (num_nonnulls(staple_cooking_type_id, staple_portion_size_id, side_form_id, soup_form_id) >= 1)
);

-- 提供しない食事（基本食箋の版に付く。提供しない日は、欠食として扱う）
--   weekday_mask: 月 = 1、火 = 2、水 = 4、木 = 8、金 = 16、土 = 32、日 = 64 の和（毎日 = 127）
create table public.diet_profile_skips (
  diet_profile_id uuid not null references public.diet_profiles (id) on delete cascade,
  meal            public.meal_slot not null,
  weekday_mask    smallint not null check (weekday_mask between 1 and 127),
  primary key (diet_profile_id, meal)
);

-- ------------------------------------------------------------
-- おやつ
--   朝・昼・夕とは別の、独立したデータ（1 日に 1 回）。曜日ごとの あり/なしを、ビットで持つ。
--     weekday_mask: 月 = 1 … 日 = 64。127 = 毎日あり、0 = なし
--   ・snack_settings   … 基本のおやつ。版管理で、不変。有効になる日から、ずっと
--   ・snack_exceptions … 期間限定のおやつ。最新に作ったものが勝つ（その期間は、基本のおやつに戻らない）
-- ------------------------------------------------------------

create table public.snack_settings (
  id           uuid primary key default gen_random_uuid(),
  resident_id  uuid not null references public.residents (id) on delete cascade,
  valid_from   date not null,                 -- この日から、有効（日単位）
  request_id   uuid references public.requests (id) on delete set null,
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  weekday_mask smallint not null,
  unique (resident_id, valid_from),
  constraint snack_settings_weekday_mask_range check (weekday_mask between 0 and 127)
);

create index snack_settings_resident_idx on public.snack_settings (resident_id, valid_from desc);

create table public.snack_exceptions (
  id           uuid primary key default gen_random_uuid(),
  resident_id  uuid not null references public.residents (id) on delete cascade,
  start_date   date not null,
  end_date     date not null,
  period       daterange generated always as (daterange(start_date, end_date, '[]')) stored,
  request_id   uuid references public.requests (id) on delete set null,
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  weekday_mask smallint not null,
  constraint snack_exceptions_end_not_before_start check (end_date >= start_date),
  constraint snack_exceptions_weekday_mask_range check (weekday_mask between 0 and 127)
);

create index snack_exceptions_resident_idx on public.snack_exceptions (resident_id, start_date);

-- ------------------------------------------------------------
-- 入力の検査
-- ------------------------------------------------------------

-- 主食の整合性チェック
--   ・米を使う炊き方 → 量が必須、かつ、その組み合わせの提供量が設定済みであること
--   ・米を使わない主食（洋食セット等）→ 量は指定できない
create function private.staple_check(p_cooking uuid, p_portion uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_rice boolean;
begin
  select is_rice into v_rice from public.cooking_types where id = p_cooking;
  if v_rice is null then
    raise exception '炊き方が見つかりません' using errcode = '23503';
  end if;
  if v_rice and p_portion is null then
    raise exception '米を使う炊き方には、量の指定が必要です' using errcode = '23514';
  end if;
  if not v_rice and p_portion is not null then
    raise exception '米を使わない主食には、量を指定できません' using errcode = '23514';
  end if;
  if v_rice and not exists (
    select 1 from public.staple_portions sp
    where sp.cooking_type_id = p_cooking and sp.portion_size_id = p_portion
  ) then
    raise exception 'この炊き方と量の提供量が、まだ設定されていません' using errcode = '23514';
  end if;
end;
$$;

revoke all on function private.staple_check(uuid, uuid)            from public, anon, authenticated;

create function public.diet_profiles_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.staple_check(new.staple_cooking_type_id, new.staple_portion_size_id);
  return new;
end;
$$;

revoke all on function public.diet_profiles_validate()              from public, anon, authenticated;

create function public.diet_profile_meals_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p_cooking uuid;
  p_portion uuid;
  e_cooking uuid;
  e_portion uuid;
begin
  -- 主食を上書きしない食事は、チェック不要
  if new.staple_cooking_type_id is null and new.staple_portion_size_id is null then
    return new;
  end if;

  select staple_cooking_type_id, staple_portion_size_id
    into p_cooking, p_portion
  from public.diet_profiles where id = new.diet_profile_id;

  if new.staple_cooking_type_id is not null then
    -- 炊き方を変える場合、量は共通の値を引き継がない（米の有無が変わる可能性があるため）
    e_cooking := new.staple_cooking_type_id;
    e_portion := new.staple_portion_size_id;
  else
    -- 量だけを変える場合、炊き方は共通と同じ
    e_cooking := p_cooking;
    e_portion := new.staple_portion_size_id;
  end if;

  perform private.staple_check(e_cooking, e_portion);
  return new;
end;
$$;

revoke all on function public.diet_profile_meals_validate()         from public, anon, authenticated;

create trigger diet_profiles_validate
  before insert on public.diet_profiles
  for each row execute function public.diet_profiles_validate();
create trigger diet_profile_meals_validate
  before insert on public.diet_profile_meals
  for each row execute function public.diet_profile_meals_validate();

-- 食箋が紐づかない期間限定の変更は、作れない。制約トリガーで、トランザクションの終わりに検査する
-- （期間を作ってから、紐づく食箋を作るため）。
create function private.meal_exceptions_check_content()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind = 'diet_override'
     and not exists (select 1 from public.diet_profiles where exception_id = new.id)
  then
    raise exception '期間限定の変更には、食箋が必要です' using errcode = '23514';
  end if;
  return null;
end;
$$;

revoke all on function private.meal_exceptions_check_content() from public, anon, authenticated;

create constraint trigger meal_exceptions_has_content
  after insert on public.meal_exceptions
  deferrable initially deferred
  for each row execute function private.meal_exceptions_check_content();

-- ------------------------------------------------------------
-- アクセス権限と RLS
--   読み取り: 有効なユーザー全員。書き込み: 関数経由のみ（クライアントからは、誰にもできない）。
-- ------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['residency_periods', 'meal_exceptions', 'diet_profiles', 'diet_profile_utensils', 'diet_profile_restrictions', 'diet_profile_meals', 'diet_profile_skips', 'snack_settings', 'snack_exceptions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.is_active_user())',
      t || '_select', t);
  end loop;
end $$;

-- ------------------------------------------------------------
-- 食箋の登録と、計算
-- ------------------------------------------------------------

-- 基本食箋の登録（内部用）。
--   p_profile の形式:
--   {
--     "staple_cooking_type_id": "...", "staple_portion_size_id": "..." | null,
--     "side_form_id": "...", "soup_form_id": "...",
--     "card_note": "..." | null,
--     "utensil_ids": ["..."], "restriction_ids": ["..."],
--     "meals": { "asa": { "staple_cooking_type_id": "...", ... }, "hiru": {...}, "yoru": {...} },
--     "skips": [ { "meal": "asa" | "hiru" | "yoru", "weekdays": [1〜7] } ]
--   }
create function private.insert_diet_profile(
  p_resident  uuid,
  p_from_date date,
  p_from_meal public.meal_slot,
  p_profile   jsonb
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id        uuid;
  v_cooking   uuid := nullif(p_profile ->> 'staple_cooking_type_id', '')::uuid;
  v_portion   uuid := nullif(p_profile ->> 'staple_portion_size_id', '')::uuid;
  v_side      uuid := nullif(p_profile ->> 'side_form_id', '')::uuid;
  v_soup      uuid := nullif(p_profile ->> 'soup_form_id', '')::uuid;
  v_utensils  uuid[] := array(select jsonb_array_elements_text(coalesce(p_profile -> 'utensil_ids', '[]'::jsonb))::uuid);
  v_restricts uuid[] := array(select jsonb_array_elements_text(coalesce(p_profile -> 'restriction_ids', '[]'::jsonb))::uuid);
  v_meal      public.meal_slot;
  v_ov        jsonb;
  v_ov_cook   uuid;
  v_ov_port   uuid;
  v_ov_side   uuid;
  v_ov_soup   uuid;
  v_skips     jsonb := coalesce(p_profile -> 'skips', '[]'::jsonb);
  v_skip      jsonb;
  v_skip_meal text;
  v_day       jsonb;
  v_day_n     int;
  v_mask      int;
  v_seen      text[] := '{}';
begin
  if v_cooking is null or v_side is null or v_soup is null then
    raise exception '主食の炊き方・副食・汁物は、必須です' using errcode = '23502';
  end if;

  -- 選べるのは、このワークスペースの、有効なマスタだけ
  perform private.require_active('cooking_types', array[v_cooking]);
  perform private.require_active('portion_sizes', array[v_portion]);
  perform private.require_active('side_forms',    array[v_side]);
  perform private.require_active('soup_forms',    array[v_soup]);
  perform private.require_active('utensils',      v_utensils);
  perform private.require_active('restrictions',  v_restricts);

  insert into public.diet_profiles (
    resident_id, valid_from, valid_from_meal,
    staple_cooking_type_id, staple_portion_size_id, side_form_id, soup_form_id,
    card_note
  ) values (
    p_resident, p_from_date, p_from_meal,
    v_cooking, v_portion, v_side, v_soup,
    nullif(btrim(p_profile ->> 'card_note'), '')
  )
  returning id into v_id;

  insert into public.diet_profile_utensils (diet_profile_id, utensil_id)
  select v_id, x from unnest(v_utensils) as x;

  insert into public.diet_profile_restrictions (diet_profile_id, restriction_id)
  select v_id, x from unnest(v_restricts) as x;

  -- 食事ごとの上書き
  foreach v_meal in array enum_range(null::public.meal_slot) loop
    v_ov := p_profile -> 'meals' -> v_meal::text;
    continue when v_ov is null or jsonb_typeof(v_ov) <> 'object' or v_ov = '{}'::jsonb;

    v_ov_cook := nullif(v_ov ->> 'staple_cooking_type_id', '')::uuid;
    v_ov_port := nullif(v_ov ->> 'staple_portion_size_id', '')::uuid;
    v_ov_side := nullif(v_ov ->> 'side_form_id', '')::uuid;
    v_ov_soup := nullif(v_ov ->> 'soup_form_id', '')::uuid;

    perform private.require_active('cooking_types', array[v_ov_cook]);
    perform private.require_active('portion_sizes', array[v_ov_port]);
    perform private.require_active('side_forms',    array[v_ov_side]);
    perform private.require_active('soup_forms',    array[v_ov_soup]);

    insert into public.diet_profile_meals (
      diet_profile_id, meal,
      staple_cooking_type_id, staple_portion_size_id, side_form_id, soup_form_id
    ) values (
      v_id, v_meal,
      v_ov_cook, v_ov_port, v_ov_side, v_ov_soup
    );
  end loop;

  -- 提供しない食事（毎日・曜日指定）。食事ごとに 1 つ。weekdays は 1（月）〜 7（日）
  if jsonb_typeof(v_skips) <> 'array' then
    raise exception '提供しない食事の形式が正しくありません' using errcode = '23514';
  end if;
  for v_skip in select * from jsonb_array_elements(v_skips) loop
    v_skip_meal := v_skip ->> 'meal';
    if jsonb_typeof(v_skip) <> 'object' or v_skip_meal is null or v_skip_meal not in ('asa', 'hiru', 'yoru') then
      raise exception '提供しない食事の指定が正しくありません' using errcode = '23514';
    end if;
    if v_skip_meal = any (v_seen) then
      raise exception '同じ食事を、2 回は指定できません' using errcode = '23514';
    end if;
    v_seen := v_seen || v_skip_meal;

    if jsonb_typeof(v_skip -> 'weekdays') <> 'array' or jsonb_array_length(v_skip -> 'weekdays') = 0 then
      raise exception '提供しない曜日を、1 つ以上選んでください' using errcode = '23514';
    end if;
    v_mask := 0;
    for v_day in select * from jsonb_array_elements(v_skip -> 'weekdays') loop
      if jsonb_typeof(v_day) <> 'number' then
        raise exception '提供しない曜日の指定が正しくありません' using errcode = '23514';
      end if;
      v_day_n := (v_day #>> '{}')::numeric::int;
      if v_day_n <> (v_day #>> '{}')::numeric or v_day_n < 1 or v_day_n > 7 then
        raise exception '提供しない曜日の指定が正しくありません' using errcode = '23514';
      end if;
      v_mask := v_mask | (1 << (v_day_n - 1));
    end loop;

    insert into public.diet_profile_skips (diet_profile_id, meal, weekday_mask)
    values (v_id, v_skip_meal::public.meal_slot, v_mask);
  end loop;

  return v_id;
end;
$$;

revoke all on function private.insert_diet_profile(uuid, date, public.meal_slot, jsonb)
  from public, anon, authenticated;

-- 食箋の計算: 期間（日付）の、利用者 × 食事ごとの食箋
--   ・入所期間に含まれる食事だけを返す。期間は、最大 62 日。
--   ・cancelled = 欠食（返すが、食数には数えない）
--   ・issue: no_profile（基本食箋がない）／ no_portion（米を使うのに量がない）／ no_grams（その組み合わせの提供量が未設定）
--   ・RLS が効く（有効なユーザーだけが読める）。
create function public.meal_plan(p_from date, p_to date)
returns table (
  resident_id            uuid,
  plan_date              date,
  meal                   public.meal_slot,
  cancelled              boolean,
  diet_profile_id        uuid,
  staple_cooking_type_id uuid,
  staple_portion_size_id uuid,
  side_form_id           uuid,
  soup_form_id           uuid,
  issue                  text
)
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_from is null or p_to is null then
    raise exception '期間の開始日と終了日を指定してください' using errcode = '23502';
  end if;
  if p_to < p_from then
    raise exception '終了日が、開始より前です' using errcode = '23514';
  end if;
  if (p_to - p_from) > 62 then
    raise exception '取得できる期間は、62 日以内です' using errcode = '23514';
  end if;

  return query
  with slots as (
    select d::date as plan_date, m as meal, public.meal_slot_index(d::date, m) as slot
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as d
    cross join unnest(enum_range(null::public.meal_slot)) as m
  ),
  present as (
    select r.id as resident_id, s.plan_date, s.meal, s.slot
    from public.residents r
    cross join slots s
    where exists (
      select 1 from public.residency_periods rp
      where rp.resident_id = r.id and rp.period @> s.slot
    )
  ),
  layered as (
    select
      c.resident_id, c.plan_date, c.meal,
      -- 欠食: 期間の欠食（依頼）、または、基本食箋の「提供しない食事」（毎日・曜日指定）
      (
        exists (
          select 1 from public.meal_exceptions e
          where e.resident_id = c.resident_id and e.kind = 'cancellation' and e.period @> c.slot
        )
        or exists (
          select 1 from public.diet_profile_skips sk
          where sk.diet_profile_id = dp.id and sk.meal = c.meal
            and ((sk.weekday_mask >> (extract(isodow from c.plan_date)::int - 1)) & 1) = 1
        )
      ) as cancelled,
      dp.id as diet_profile_id,
      dp.staple_cooking_type_id as dp_c,  dp.staple_portion_size_id as dp_p,
      dp.side_form_id as dp_side,         dp.soup_form_id as dp_soup,
      dm.staple_cooking_type_id as dm_c,  dm.staple_portion_size_id as dm_p,
      dm.side_form_id as dm_side,         dm.soup_form_id as dm_soup
    from present c
    left join lateral (
      -- 期間限定の食箋（その食事を含む期間に紐づくもの）を、先に。なければ、基本食箋の最新の版
      select d0.* from public.diet_profiles d0
      left join public.meal_exceptions te on te.id = d0.exception_id
      where d0.resident_id = c.resident_id
        and (
          (d0.exception_id is null and d0.valid_from_slot <= c.slot)
          or (
            te.kind = 'diet_override' and te.period @> c.slot
            -- あとに承認された基本食箋の版が、この食事から効いているなら、期間限定の食箋は使わない
            and not exists (
              select 1 from public.diet_profiles nb
              where nb.resident_id = d0.resident_id
                and nb.exception_id is null
                and nb.created_at > d0.created_at
                and nb.valid_from_slot >= lower(te.period)
                and nb.valid_from_slot <= c.slot
            )
          )
        )
      order by (d0.exception_id is not null) desc,
               te.created_at desc nulls last,
               d0.valid_from_slot desc,
               d0.id desc
      limit 1
    ) dp on true
    left join public.diet_profile_meals dm on dm.diet_profile_id = dp.id and dm.meal = c.meal
  ),
  stapled as (
    select l.*,
      coalesce(l.dm_c, l.dp_c) as c2,
      -- 食事ごとに炊き方を変えたときは、共通の量を引き継がない
      case when l.dm_c is not null then l.dm_p
           else coalesce(l.dm_p, l.dp_p) end as p2
    from layered l
  )
  select
    s.resident_id, s.plan_date, s.meal, s.cancelled, s.diet_profile_id,
    s.c2,
    case when ct.is_rice then s.p2 end,
    coalesce(s.dm_side, s.dp_side),
    coalesce(s.dm_soup, s.dp_soup),
    case
      when s.diet_profile_id is null then 'no_profile'
      when ct.is_rice and s.p2 is null then 'no_portion'
      when ct.is_rice and not exists (
        select 1 from public.staple_portions sp
        where sp.cooking_type_id = s.c2 and sp.portion_size_id = s.p2
      ) then 'no_grams'
    end
  from stapled s
  left join public.cooking_types ct on ct.id = s.c2;
end;
$$;

revoke all on function public.meal_plan(date, date) from public, anon;
grant execute on function public.meal_plan(date, date) to authenticated;

-- 依頼の payload → 曜日のビット
--   payload.weekdays（1〜7 の整数の配列。空 = なし）
create function private.snack_weekday_mask(p_payload jsonb)
returns smallint
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_day   jsonb;
  v_day_n int;
  v_mask  int := 0;
begin
  if jsonb_typeof(p_payload -> 'weekdays') = 'array' then
    for v_day in select * from jsonb_array_elements(p_payload -> 'weekdays') loop
      if jsonb_typeof(v_day) <> 'number' then
        raise exception 'おやつの曜日の指定が正しくありません' using errcode = '23514';
      end if;
      v_day_n := (v_day #>> '{}')::numeric::int;
      if v_day_n <> (v_day #>> '{}')::numeric or v_day_n < 1 or v_day_n > 7 then
        raise exception 'おやつの曜日の指定が正しくありません' using errcode = '23514';
      end if;
      v_mask := v_mask | (1 << (v_day_n - 1));
    end loop;
    return v_mask;
  end if;

  raise exception 'おやつの曜日を指定してください' using errcode = '23514';
end;
$$;

revoke all on function private.snack_weekday_mask(jsonb) from public, anon, authenticated;

-- おやつの計算: 入所中の日ごとの、おやつの有無
--   入所中の日: その日の朝〜夕の、どれか 1 食でも、入所期間に重なる日（朝・昼・夕の欠食とは、無関係）
--   値: 期間限定（最新に作ったもの）→ 基本のおやつ（その日に有効な最新の版）→ なし。その日の曜日のビットで決める
create function public.snack_plan(p_from date, p_to date)
returns table (
  resident_id uuid,
  plan_date   date,
  snack       boolean
)
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_from is null or p_to is null then
    raise exception '期間の開始日と終了日を指定してください' using errcode = '23502';
  end if;
  if p_to < p_from then
    raise exception '終了日が、開始より前です' using errcode = '23514';
  end if;
  if (p_to - p_from) > 62 then
    raise exception '取得できる期間は、62 日以内です' using errcode = '23514';
  end if;

  return query
  select
    r.id,
    d.plan_date,
    coalesce(
      (select ((e.weekday_mask >> (extract(isodow from d.plan_date)::int - 1)) & 1) = 1
         from public.snack_exceptions e
        where e.resident_id = r.id and e.period @> d.plan_date
        order by e.created_at desc, e.id desc
        limit 1),
      (select ((s.weekday_mask >> (extract(isodow from d.plan_date)::int - 1)) & 1) = 1
         from public.snack_settings s
        where s.resident_id = r.id and s.valid_from <= d.plan_date
        order by s.valid_from desc
        limit 1),
      false
    )
  from public.residents r
  cross join (
    select g::date as plan_date
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as g
  ) d
  where exists (
    select 1 from public.residency_periods rp
    where rp.resident_id = r.id
      and rp.period && int8range(
            public.meal_slot_index(d.plan_date, 'asa'),
            public.meal_slot_index(d.plan_date, 'yoru'),
            '[]')
  );
end;
$$;

revoke all on function public.snack_plan(date, date) from public, anon;
grant execute on function public.snack_plan(date, date) to authenticated;

-- 1 日の食数（集計）
--   dimension: served（提供食数）／ cancelled（欠食）／ cook（調理数 = 提供食数。検食の行を含む）／
--              staple（主食: key_id = 炊き方, key2_id = 量）／ side（副食）／ soup（汁物）／
--              snack（おやつ。1 日につき、1 人 1 食。meal は NULL）／ issue（食箋が不完全な人）
--   欠食の人は、served・staple・side・soup に、数えない。
create function public.meal_counts(p_date date)
returns table (meal public.meal_slot, dimension text, key_id uuid, key2_id uuid, quantity bigint)
language sql
stable
set search_path = ''
as $$
  with p as (select * from public.meal_plan(p_date, p_date))
  select p.meal, 'served'::text, null::uuid, null::uuid, count(*) filter (where not p.cancelled)
  from p group by p.meal
  union all
  select p.meal, 'cancelled', null, null, count(*) filter (where p.cancelled)
  from p group by p.meal
  union all
  -- 調理数 = 提供食数（検食の行を含む）
  select p.meal, 'cook', null, null, count(*) filter (where not p.cancelled)
  from p group by p.meal
  union all
  select p.meal, 'staple', p.staple_cooking_type_id, p.staple_portion_size_id, count(*)
  from p where not p.cancelled and p.staple_cooking_type_id is not null
  group by p.meal, p.staple_cooking_type_id, p.staple_portion_size_id
  union all
  select p.meal, 'side', p.side_form_id, null, count(*)
  from p where not p.cancelled and p.side_form_id is not null
  group by p.meal, p.side_form_id
  union all
  select p.meal, 'soup', p.soup_form_id, null, count(*)
  from p where not p.cancelled and p.soup_form_id is not null
  group by p.meal, p.soup_form_id
  union all
  select null::public.meal_slot, 'snack', null, null, count(*)
  from public.snack_plan(p_date, p_date) sp where sp.snack
  having count(*) > 0
  union all
  select p.meal, 'issue', null, null, count(*)
  from p where not p.cancelled and p.issue is not null
  group by p.meal
$$;

revoke all on function public.meal_counts(date)             from public, anon;
grant execute on function public.meal_counts(date)          to authenticated;

-- 炊飯量: 食事 × 炊き方ごとの、炊飯前の米の重さ（g）と、水の量（ml）
--   水は、合計に入る行のうち 1 つでも未設定なら、合計は null（足りない数を、黙って出さない）。
create function public.rice_requirements(p_date date)
returns table (meal public.meal_slot, cooking_type_id uuid, servings bigint, grams numeric, water_ml numeric)
language sql
stable
set search_path = ''
as $$
  with p as (select * from public.meal_plan(p_date, p_date))
  select p.meal, p.staple_cooking_type_id,
         count(*)::bigint, sum(sp.grams),
         -- 1 食でも水が未設定なら、この炊き方の水の合計は出さない
         case when bool_or(sp.water_ml is null) then null else sum(sp.water_ml) end
  from p
  join public.cooking_types ct on ct.id = p.staple_cooking_type_id and ct.is_rice
  join public.staple_portions sp
    on sp.cooking_type_id = p.staple_cooking_type_id and sp.portion_size_id = p.staple_portion_size_id
  where not p.cancelled
  group by p.meal, p.staple_cooking_type_id
$$;

revoke all on function public.rice_requirements(date)    from public, anon;
grant execute on function public.rice_requirements(date) to authenticated;

-- ============================================================
-- 8. 依頼・承認
-- ============================================================

-- 方針
--   承認制（厨房の承認が要る）: 食事の形態の変更（基本食箋の変更・期間限定の変更）、食事停止（欠食・欠食の終了）、おやつの変更
--   承認なし（すぐ反映して、厨房に通知する）: 入所（新規の利用者・再入所）、退所、アレルギーの変更
--
--   ・承認なしの種類も、「依頼」として記録する。依頼を作ると同時に反映して、「承認済み（自動反映）」にする。
--     誰が・いつ・誰からの依頼で、が、同じ表（requests）に残る。
--   ・承認制の種類は、クライアントから直接変更できない。反映できるのは、承認の関数（approve_request）だけ。
--     システム管理者も、承認を迂回できない。
--   ・依頼を作るときに、承認したときと同じ処理を「試しに実行して、取り消す」ことで、入力を検証する。
--     （承認のときに、初めて、入力の誤りが分かる、ということを避ける）
--   ・締切（deadline_rules）は、警告のみ。依頼は、送れる。
--   ・厨房（とシステム管理者）に、通知を作る（notifications）。既読は、人ごとに持つ。
--   ・アレルギーは、変更の履歴（いつ・誰が・前 → 後）を残す。アレルゲンを消す・「なし」に変える変更は、通知で目立たせる。
--   ・退所のとき、最後の食事より後ろの、承認待ちの依頼は、自動で取り下げる。

-- ------------------------------------------------------------
-- アレルギーの変更履歴
-- ------------------------------------------------------------

create table public.resident_allergy_history (
  id                    uuid primary key default gen_random_uuid(),
  resident_id           uuid not null references public.residents (id) on delete cascade,
  request_id            uuid references public.requests (id) on delete set null,
  changed_by            uuid references public.profiles (id) on delete set null default auth.uid(),
  requested_by_staff_id uuid references public.staff (id),
  changed_at            timestamptz not null default clock_timestamp(),
  before                jsonb,                       -- 変更前（{"status", "allergen_ids", "note"}）。登録のときは null
  after                 jsonb not null,              -- 変更後
  direction             text not null check (direction in ('initial', 'added', 'removed', 'changed'))
);

create index resident_allergy_history_resident_idx on public.resident_allergy_history (resident_id, changed_at desc);
alter table public.resident_allergy_history enable row level security;
revoke all on public.resident_allergy_history from anon, authenticated;
grant select on public.resident_allergy_history to authenticated;
create policy resident_allergy_history_select on public.resident_allergy_history for select to authenticated
  using (public.is_active_user());

-- ------------------------------------------------------------
-- 依頼の内部の判定
-- ------------------------------------------------------------

-- 締切の判定（deadline_rules の設定による。日本時間）。TypeScript の checkRequestDeadline と同じ規則。
--   ちょうど締切の時刻までは、まだ間に合う。
create function private.deadline_status(p_target date, p_at timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  with s as (
    select
      coalesce((select days_before from public.deadline_rules where stage = 1), 5)  as d1,
      coalesce((select hour        from public.deadline_rules where stage = 1), 15) as h1,
      coalesce((select days_before from public.deadline_rules where stage = 2), 2)  as d2,
      coalesce((select hour        from public.deadline_rules where stage = 2), 15) as h2
  )
  select case
    when p_target is null then 'normal'
    when p_at > (((p_target - s.d2)::timestamp + make_interval(hours => s.h2)) at time zone 'Asia/Tokyo') then 'past_second'
    when p_at > (((p_target - s.d1)::timestamp + make_interval(hours => s.h1)) at time zone 'Asia/Tokyo') then 'past_first'
    else 'normal'
  end
  from s
$$;

revoke all on function private.deadline_status(date, timestamptz) from public, anon, authenticated;

-- 承認が要る種類（TypeScript の REQUIRES_APPROVAL と同じ）
create function private.requires_approval(p_kind public.request_kind)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_kind in ('diet_change', 'temporary_change', 'cancellation', 'resume', 'snack_change')
$$;

revoke all on function private.requires_approval(public.request_kind) from public, anon, authenticated;

-- 時刻から、入所の最初の食事・退所の最後の食事を決める
--   入所（start）: その時刻以降に、最初に提供される食事（ちょうどの時刻は、その食事を含む）
--   退所（end）  : その時刻以前に、最後に提供された食事（ちょうどの時刻は、その食事を含む）
--   夕食のあとの入所は翌日の朝、朝食より前の退所は前日の夕が、それぞれの食事になる。
--   設定の行がなければ、既定値（07:30・12:00・18:00）で判定する。
create function private.resolve_stay_slot(p_date date, p_time time, p_edge text)
returns table (slot_date date, slot_meal public.meal_slot)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_asa  time := private.serve_time_of('asa');
  v_hiru time := private.serve_time_of('hiru');
  v_yoru time := private.serve_time_of('yoru');
begin
  if p_edge = 'start' then
    if    p_time <= v_asa  then return query select p_date, 'asa'::public.meal_slot;
    elsif p_time <= v_hiru then return query select p_date, 'hiru'::public.meal_slot;
    elsif p_time <= v_yoru then return query select p_date, 'yoru'::public.meal_slot;
    else                        return query select p_date + 1, 'asa'::public.meal_slot;
    end if;
  elsif p_edge = 'end' then
    if    p_time >= v_yoru then return query select p_date, 'yoru'::public.meal_slot;
    elsif p_time >= v_hiru then return query select p_date, 'hiru'::public.meal_slot;
    elsif p_time >= v_asa  then return query select p_date, 'asa'::public.meal_slot;
    else                        return query select p_date - 1, 'yoru'::public.meal_slot;
    end if;
  else
    raise exception 'p_edge は start か end です' using errcode = '22023';
  end if;
end;
$$;

revoke all on function private.resolve_stay_slot(date, time, text) from public, anon, authenticated;

-- payload.time（'HH:MM'）を、取り出す。なければ、エラー
create function private.require_payload_time(p_payload jsonb, p_label text)
returns time
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_text text := p_payload ->> 'time';
begin
  if v_text is null or v_text !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception '%の時刻（HH:MM）を指定してください', p_label using errcode = '23502';
  end if;
  return v_text::time;
end;
$$;

revoke all on function private.require_payload_time(jsonb, text) from public, anon, authenticated;

-- 食事の変更の対象が、入所期間に収まっているかの検査
--   p_from_slot〜p_to_slot（meal_slot_index、両端を含む）が、1 つの入所期間に収まること。
--   p_to_slot が NULL のときは、p_from_slot の 1 食だけを見る（終わりのない変更は、
--   始まりが入所期間の中にあればよい）。
create function private.assert_within_stay(p_resident uuid, p_from_slot bigint, p_to_slot bigint)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_to   bigint := coalesce(p_to_slot, p_from_slot);
  v_last record;
  v_meal text;
begin
  if exists (
    select 1 from public.residency_periods rp
     where rp.resident_id = p_resident
       and rp.period @> int8range(p_from_slot, v_to, '[]')
  ) then
    return;
  end if;

  select * into v_last
    from public.residency_periods
   where resident_id = p_resident
   order by start_date desc, start_meal desc
   limit 1;

  if not found then
    raise exception 'この利用者には、入所の記録がありません' using errcode = '23514';
  end if;

  v_meal := case v_last.end_meal when 'asa' then '朝食' when 'hiru' then '昼食' else '夕食' end;
  if v_last.end_date is not null and v_to > public.meal_slot_index(v_last.end_date, v_last.end_meal) then
    raise exception '退所後の食事は、変更できません（最後の提供は、%の%です）',
      to_char(v_last.end_date, 'FMMM"月"FMDD"日"'), v_meal using errcode = '23514';
  end if;

  if p_from_slot < public.meal_slot_index(v_last.start_date, v_last.start_meal) then
    raise exception '入所前の食事は、変更できません（入所は、%の%からです）',
      to_char(v_last.start_date, 'FMMM"月"FMDD"日"'),
      case v_last.start_meal when 'asa' then '朝食' when 'hiru' then '昼食' else '夕食' end
      using errcode = '23514';
  end if;

  raise exception '入所期間の外の食事は、変更できません' using errcode = '23514';
end;
$$;

revoke all on function private.assert_within_stay(uuid, bigint, bigint) from public, anon, authenticated;

create function private.assert_snack_day_in_stay(p_resident uuid, p_day date)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.residency_periods rp
     where rp.resident_id = p_resident
       and rp.period && int8range(
             public.meal_slot_index(p_day, 'asa'),
             public.meal_slot_index(p_day, 'yoru'),
             '[]')
  ) then
    return;
  end if;
  raise exception '入所期間の外の日は、おやつを変更できません（%）', to_char(p_day, 'FMMM"月"FMDD"日"')
    using errcode = '23514';
end;
$$;

revoke all on function private.assert_snack_day_in_stay(uuid, date) from public, anon, authenticated;

comment on function private.assert_snack_day_in_stay(uuid, date) is
  'その日の食事が、1 食でも入所期間にかかっていればよい（重なり判定）。assert_within_stay は、範囲全体が入所期間に収まる必要がある（包含判定）。意図的に別の判定。';

-- ------------------------------------------------------------
-- 依頼の反映と、作成
-- ------------------------------------------------------------

-- 依頼の反映（承認のときに実行。依頼を作るときの検証でも、試しに実行して、取り消す）
create function private.apply_request(
  p_kind       public.request_kind,
  p_resident   uuid,
  p_start_date date,
  p_start_meal public.meal_slot,
  p_end_date   date,
  p_end_meal   public.meal_slot,
  p_payload    jsonb,
  p_request_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_profile  uuid;
  v_period   record;
  v_exc      record;
  v_time     time;
  v_exc_id   uuid;
  v_snack_mask smallint;
begin
  case p_kind

    when 'admission' then
      if p_start_date is null then
        raise exception '入所日を指定してください' using errcode = '23502';
      end if;
      v_time := coalesce(
        case when p_payload ? 'time' then private.require_payload_time(p_payload, '入所') end,
        private.serve_time_of(p_start_meal));
      if exists (select 1 from public.residency_periods where resident_id = p_resident and end_date is null) then
        raise exception 'この利用者は、すでに入所中です（退所の依頼が先に必要です）' using errcode = '23514';
      end if;
      insert into public.residency_periods (resident_id, start_date, start_meal, start_time, request_id)
      values (p_resident, p_start_date, p_start_meal, v_time, p_request_id);
      v_profile := private.insert_diet_profile(p_resident, p_start_date, p_start_meal, p_payload -> 'profile');
      update public.diet_profiles set request_id = p_request_id where id = v_profile;
      perform private.apply_allergy(p_resident, p_payload -> 'allergy');
      -- 最初のおやつの設定（payload.profile.snack。なければ「なし」。ありは、毎日あり）
      insert into public.snack_settings (resident_id, valid_from, weekday_mask, request_id)
      values (p_resident, p_start_date, case when coalesce((p_payload -> 'profile' ->> 'snack')::boolean, false) then 127 else 0 end, p_request_id)
      on conflict (resident_id, valid_from) do update set weekday_mask = excluded.weekday_mask, request_id = excluded.request_id;

    when 'discharge' then
      if p_end_date is null then
        raise exception '退所の最後の食事を指定してください' using errcode = '23502';
      end if;
      v_time := coalesce(
        case when p_payload ? 'time' then private.require_payload_time(p_payload, '退所') end,
        private.serve_time_of(p_end_meal));
      select id, public.meal_slot_index(start_date, start_meal) as start_slot into v_period
        from public.residency_periods
       where resident_id = p_resident and end_date is null;
      if not found then
        raise exception '入所中の期間がありません' using errcode = '23514';
      end if;
      if public.meal_slot_index(p_end_date, p_end_meal) < v_period.start_slot then
        raise exception '退所の日時が、入所の日時より前です' using errcode = '23514';
      end if;
      update public.residency_periods
         set end_date = p_end_date, end_meal = p_end_meal, end_time = v_time
       where id = v_period.id;

    when 'diet_change' then
      if p_start_date is null then
        raise exception '適用を始める日を指定してください' using errcode = '23502';
      end if;
      if not exists (select 1 from public.diet_profiles where resident_id = p_resident and exception_id is null) then
        raise exception 'この利用者には、まだ基本食箋がありません（入所の承認が先に必要です）' using errcode = '23514';
      end if;
      perform private.assert_within_stay(p_resident, public.meal_slot_index(p_start_date, p_start_meal), null);
      v_profile := private.insert_diet_profile(p_resident, p_start_date, p_start_meal, p_payload -> 'profile');
      update public.diet_profiles set request_id = p_request_id where id = v_profile;

    when 'snack_change' then
      if p_start_date is null then
        raise exception '適用を始める日を指定してください' using errcode = '23502';
      end if;
      -- 曜日ごとの、あり/なし
      v_snack_mask := private.snack_weekday_mask(p_payload);
      if p_end_date is not null and p_end_date < p_start_date then
        raise exception 'おやつの終了日が、開始日より前です' using errcode = '23514';
      end if;
      perform private.assert_snack_day_in_stay(p_resident, p_start_date);
      if p_end_date is null then
        -- 終了日なし: 開始日から、ずっと（新しい版）
        insert into public.snack_settings (resident_id, valid_from, weekday_mask, request_id)
        values (p_resident, p_start_date, v_snack_mask, p_request_id)
        on conflict (resident_id, valid_from) do update set weekday_mask = excluded.weekday_mask, request_id = excluded.request_id;
      else
        -- 終了日あり: 期間限定
        perform private.assert_snack_day_in_stay(p_resident, p_end_date);
        insert into public.snack_exceptions (resident_id, start_date, end_date, weekday_mask, request_id)
        values (p_resident, p_start_date, p_end_date, v_snack_mask, p_request_id);
      end if;

    when 'allergy_change' then
      perform private.apply_allergy(p_resident, p_payload -> 'allergy');

    when 'temporary_change' then
      if p_start_date is null or p_end_date is null then
        raise exception '期間限定の変更は、開始と終了を指定してください' using errcode = '23502';
      end if;
      perform private.assert_within_stay(
        p_resident,
        public.meal_slot_index(p_start_date, p_start_meal),
        public.meal_slot_index(p_end_date, p_end_meal));

      -- 期間中の食箋（基本食箋と同じ中身）を、期間に紐づけて保存する
      if jsonb_typeof(p_payload -> 'profile') is distinct from 'object' then
        raise exception '期間限定の変更の形式が正しくありません' using errcode = '23514';
      end if;
      insert into public.meal_exceptions (
        resident_id, kind, start_date, start_meal, end_date, end_meal, request_id
      ) values (
        p_resident, 'diet_override', p_start_date, p_start_meal, p_end_date, p_end_meal, p_request_id
      )
      returning id into v_exc_id;
      v_profile := private.insert_diet_profile(p_resident, p_start_date, p_start_meal, p_payload -> 'profile');
      update public.diet_profiles set exception_id = v_exc_id, request_id = p_request_id where id = v_profile;

    when 'cancellation' then
      if p_start_date is null then
        raise exception '欠食の開始を指定してください' using errcode = '23502';
      end if;
      perform private.assert_within_stay(
        p_resident,
        public.meal_slot_index(p_start_date, p_start_meal),
        case when p_end_date is null then null else public.meal_slot_index(p_end_date, p_end_meal) end);
      insert into public.meal_exceptions (
        resident_id, kind, start_date, start_meal, end_date, end_meal, request_id
      ) values (
        p_resident, 'cancellation', p_start_date, p_start_meal, p_end_date, p_end_meal, p_request_id
      );

    when 'resume' then
      if p_end_date is null then
        raise exception '欠食の最後の食事を指定してください' using errcode = '23502';
      end if;
      select id, public.meal_slot_index(start_date, start_meal) as start_slot into v_exc
        from public.meal_exceptions
       where id = nullif(p_payload ->> 'exception_id', '')::uuid
         and resident_id = p_resident and kind = 'cancellation' and end_date is null;
      if not found then
        raise exception '終了未定の欠食が見つかりません（すでに終了している、または、存在しません）' using errcode = '23514';
      end if;
      if public.meal_slot_index(p_end_date, p_end_meal) < v_exc.start_slot then
        raise exception '欠食の終了が、開始より前です' using errcode = '23514';
      end if;
      perform private.assert_within_stay(p_resident, v_exc.start_slot, public.meal_slot_index(p_end_date, p_end_meal));
      update public.meal_exceptions set end_date = p_end_date, end_meal = p_end_meal where id = v_exc.id;

  end case;
end;
$$;

revoke all on function private.apply_request(public.request_kind, uuid, date, public.meal_slot, date, public.meal_slot, jsonb, uuid)
  from public, anon, authenticated;

-- 依頼の作成（内部）
--   ・入所・退所は、時刻（payload.time）から食事を決めて、渡された食事を上書きする。
--   ・対象日が今日（JST）より前の、基本食箋の変更・期間限定の変更・欠食・再開・おやつの変更は、受け付けない。
--     入所・退所は、すでに起きたことを後から登録する運用があるので、対象にしない。
--   ・試しに反映して（取り消す）、入力を検証してから、依頼を保存する。
--   ・承認が要らない種類は、作成と同時に反映する。
create function private.insert_request(
  p_kind         public.request_kind,
  p_resident     uuid,
  p_start_date   date,
  p_start_meal   public.meal_slot,
  p_end_date     date,
  p_end_meal     public.meal_slot,
  p_payload      jsonb,
  p_memo         text,
  p_requested_by uuid
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id         uuid;
  v_target     date;
  v_auto       boolean := not private.requires_approval(p_kind);
  v_before     jsonb;
  v_after      jsonb;
  v_is_new     boolean;
  v_withdrawn  integer := 0;
  v_extra      jsonb := '{}'::jsonb;
  v_notif_kind public.notification_kind;
  v_start_date date := p_start_date;
  v_start_meal public.meal_slot := p_start_meal;
  v_end_date   date := p_end_date;
  v_end_meal   public.meal_slot := p_end_meal;
  v_slot       record;
begin
  perform private.require_staff(p_requested_by);

  -- 入所・退所: 最初/最後の食事は、時刻から決める。渡された食事は、使わない。
  if p_kind = 'admission' then
    if p_start_date is null then
      raise exception '入所日を指定してください' using errcode = '23502';
    end if;
    select * into v_slot from private.resolve_stay_slot(
      p_start_date, private.require_payload_time(p_payload, '入所'), 'start');
    v_start_date := v_slot.slot_date;
    v_start_meal := v_slot.slot_meal;
  elsif p_kind = 'discharge' then
    if p_end_date is null then
      raise exception '退所日を指定してください' using errcode = '23502';
    end if;
    select * into v_slot from private.resolve_stay_slot(
      p_end_date, private.require_payload_time(p_payload, '退所'), 'end');
    v_end_date := v_slot.slot_date;
    v_end_meal := v_slot.slot_meal;
  end if;

  -- おやつは、日単位。依頼の食事は、その日の最初（朝）と最後（夕）に、そろえる
  if p_kind = 'snack_change' then
    if p_start_date is null then
      raise exception '適用を始める日を指定してください' using errcode = '23502';
    end if;
    v_start_meal := 'asa';
    v_end_meal := case when p_end_date is null then null else 'yoru'::public.meal_slot end;
  end if;

  -- 締切の判定は、「変更が効き始める日」を基準にする（退所・再開は、終了の日）
  v_target := case p_kind when 'discharge' then v_end_date when 'resume' then v_end_date else v_start_date end;

  -- 過去の日付は、入所期間の検査（試し反映の中）より先に、断る（理由が分かりやすい）
  if p_kind in ('diet_change', 'temporary_change', 'cancellation', 'resume', 'snack_change')
     and v_target < (now() at time zone 'Asia/Tokyo')::date then
    raise exception '対象の日が、過去の日付になっています';
  end if;

  -- 試しに反映して、必ず取り消す（サブトランザクション）。入力に誤りがあれば、ここで、例外になる。
  begin
    perform private.apply_request(p_kind, p_resident, v_start_date, v_start_meal, v_end_date, v_end_meal, p_payload, null);
    raise exception '__dry_run_ok__' using errcode = 'P0001';
  exception
    when sqlstate 'P0001' then
      if sqlerrm <> '__dry_run_ok__' then
        raise;
      end if;
  end;

  -- 反映の前の状態（通知・履歴のため）
  if p_kind = 'allergy_change' then
    v_before := private.allergy_snapshot(p_resident);
  end if;
  if p_kind = 'admission' then
    v_is_new := not exists (select 1 from public.residency_periods where resident_id = p_resident);
  end if;

  insert into public.requests (
    resident_id, kind, start_date, start_meal, end_date, end_meal,
    payload, memo, requested_by_staff_id, deadline_status
  ) values (
    p_resident, p_kind, v_start_date, v_start_meal, v_end_date, v_end_meal,
    coalesce(p_payload, '{}'::jsonb),
    nullif(btrim(p_memo), ''), p_requested_by,
    private.deadline_status(v_target, now())
  )
  returning id into v_id;

  if not v_auto then
    -- 承認が要る依頼: 厨房に、届いたことを通知する
    insert into public.notifications (kind, resident_id, request_id, payload)
    values ('request_received', p_resident, v_id,
      jsonb_build_object('request_kind', p_kind, 'start_date', v_start_date, 'start_meal', v_start_meal,
                         'end_date', v_end_date, 'end_meal', v_end_meal));
    return v_id;
  end if;

  -- 承認が要らない依頼: 作成と同時に反映する
  perform private.apply_request(p_kind, p_resident, v_start_date, v_start_meal, v_end_date, v_end_meal, p_payload, v_id);

  update public.requests
     set status = 'approved', auto_applied = true, reviewed_at = clock_timestamp()
   where id = v_id;

  case p_kind
    when 'admission' then
      v_notif_kind := 'admitted';
      v_extra := jsonb_build_object('is_new', v_is_new);
      -- 入所のときの、最初のアレルギーの記録
      v_after := private.allergy_snapshot(p_resident);
      insert into public.resident_allergy_history (resident_id, request_id, requested_by_staff_id, before, after, direction)
      values (p_resident, v_id, p_requested_by, null, v_after, 'initial');

    when 'discharge' then
      v_notif_kind := 'discharged';
      -- 最後の食事より後ろの、承認待ちの依頼は、自動で取り下げる
      update public.requests
         set status = 'withdrawn', withdrawn_at = clock_timestamp(),
             withdrawn_reason = '退所のため、自動で取り下げました'
       where resident_id = p_resident and status = 'pending' and id <> v_id
         and public.meal_slot_index(coalesce(start_date, end_date), coalesce(start_meal, end_meal))
             > public.meal_slot_index(v_end_date, v_end_meal);
      get diagnostics v_withdrawn = row_count;
      v_extra := jsonb_build_object('withdrawn_count', v_withdrawn);

    when 'allergy_change' then
      v_notif_kind := 'allergy_changed';
      v_after := private.allergy_snapshot(p_resident);
      insert into public.resident_allergy_history (resident_id, request_id, requested_by_staff_id, before, after, direction)
      values (p_resident, v_id, p_requested_by, v_before, v_after, private.allergy_direction(v_before, v_after));
      v_extra := jsonb_build_object('direction', private.allergy_direction(v_before, v_after));
  end case;

  insert into public.notifications (kind, resident_id, request_id, payload)
  values (v_notif_kind, p_resident, v_id,
    jsonb_build_object('request_kind', p_kind, 'start_date', v_start_date, 'start_meal', v_start_meal,
                       'end_date', v_end_date, 'end_meal', v_end_meal) || v_extra);

  return v_id;
end;
$$;

revoke all on function private.insert_request(public.request_kind, uuid, date, public.meal_slot, date, public.meal_slot, jsonb, text, uuid)
  from public, anon, authenticated;

-- ------------------------------------------------------------
-- 画面から呼ぶ関数
-- ------------------------------------------------------------

-- 新しい利用者の登録 = 入所の依頼（介護施設・システム管理者）。承認なしで、すぐ反映される。
create function public.submit_new_resident(
  p_family_name     text,
  p_given_name      text,
  p_family_furigana text,
  p_given_furigana  text,
  p_birth_date      date,
  p_floor           integer,
  p_room            integer,
  p_start_date      date,
  p_start_time      time,
  p_profile         jsonb,
  p_allergy         jsonb,
  p_requested_by    uuid,
  p_memo            text default null,
  p_is_tasting      boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.has_role(array['facility', 'owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;
  if p_family_name is null or length(btrim(p_family_name)) = 0 then
    raise exception '姓を入力してください' using errcode = '23514';
  end if;
  if p_given_name is null or length(btrim(p_given_name)) = 0 then
    raise exception '名を入力してください' using errcode = '23514';
  end if;
  if p_birth_date is null then
    raise exception '生年月日を入力してください' using errcode = '23514';
  end if;
  if p_start_time is null then
    raise exception '入所の時刻（HH:MM）を指定してください' using errcode = '23502';
  end if;
  -- 利用者を作る前に、依頼元を確認する（誤りなら、何も作らない）
  perform private.require_staff(p_requested_by);

  insert into public.residents (
    family_name, given_name, family_furigana, given_furigana, birth_date, floor, room, allergy_status, is_tasting
  )
  values (
    btrim(p_family_name), btrim(p_given_name),
    nullif(btrim(p_family_furigana), ''), nullif(btrim(p_given_furigana), ''), p_birth_date,
    p_floor, p_room,
    'unconfirmed', coalesce(p_is_tasting, false)
  )
  returning id into v_id;

  perform private.insert_request(
    'admission', v_id, p_start_date, null, null, null,
    jsonb_build_object('profile', p_profile, 'allergy', p_allergy, 'time', to_char(p_start_time, 'HH24:MI')),
    p_memo, p_requested_by
  );

  return v_id;
end;
$$;

revoke all on function public.submit_new_resident(text, text, text, text, date, integer, integer, date, time, jsonb, jsonb, uuid, text, boolean)
  from public, anon;
grant execute on function public.submit_new_resident(text, text, text, text, date, integer, integer, date, time, jsonb, jsonb, uuid, text, boolean)
  to authenticated;

-- 依頼の送信（介護施設・システム管理者）
--   p_payload の形式（種類ごと）:
--     admission / diet_change : {"profile": {...}}（admission は、{"profile": {...}, "allergy": {...}, "time": "HH:MM"}）
--     discharge               : {"time": "HH:MM"}
--     allergy_change          : {"allergy": {"status": ..., "allergen_ids": [...], "note": ...}}
--     temporary_change        : {"profile": {...}}
--     snack_change            : {"weekdays": [1〜7]}
--     resume                  : {"exception_id": "..."}
--     cancellation            : {}
create function public.submit_request(
  p_kind         public.request_kind,
  p_resident_id  uuid,
  p_requested_by uuid,
  p_start_date   date default null,
  p_start_meal   public.meal_slot default null,
  p_end_date     date default null,
  p_end_meal     public.meal_slot default null,
  p_payload      jsonb default '{}'::jsonb,
  p_memo         text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role(array['facility', 'owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;
  if not exists (select 1 from public.residents where id = p_resident_id) then
    raise exception '利用者が見つかりません' using errcode = 'P0002';
  end if;

  return private.insert_request(
    p_kind, p_resident_id, p_start_date, p_start_meal, p_end_date, p_end_meal,
    p_payload, p_memo, p_requested_by
  );
end;
$$;

revoke all on function public.submit_request(public.request_kind, uuid, uuid, date, public.meal_slot, date, public.meal_slot, jsonb, text)
  from public, anon;
grant execute on function public.submit_request(public.request_kind, uuid, uuid, date, public.meal_slot, date, public.meal_slot, jsonb, text)
  to authenticated;

-- 承認（厨房・システム管理者）: 依頼の内容を反映して、承認済みにする。1 つのトランザクション。
create function public.approve_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.requests;
begin
  if not public.has_role(array['kitchen', 'owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;

  select * into v_req from public.requests
   where id = p_request_id
   for update;
  if not found then
    raise exception '依頼が見つかりません' using errcode = 'P0002';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'この依頼は、すでに処理されています（承認待ちではありません）' using errcode = '23514';
  end if;

  perform private.apply_request(
    v_req.kind, v_req.resident_id, v_req.start_date, v_req.start_meal,
    v_req.end_date, v_req.end_meal, v_req.payload, v_req.id
  );

  update public.requests
     set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
   where id = v_req.id;
end;
$$;

revoke all on function public.approve_request(uuid)       from public, anon;
grant execute on function public.approve_request(uuid)      to authenticated;

-- 否認（厨房・システム管理者）: 何も反映しない。理由を残す。
create function public.reject_request(p_request_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role(array['kitchen', 'owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;

  update public.requests
     set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(),
         review_note = nullif(btrim(p_note), '')
   where id = p_request_id and status = 'pending';

  if not found then
    raise exception '承認待ちの依頼が見つかりません（すでに処理されている、または、存在しません）' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.reject_request(uuid, text)  from public, anon;
grant execute on function public.reject_request(uuid, text) to authenticated;

-- 取り下げ（介護施設・システム管理者）: 承認される前の依頼だけ
create function public.withdraw_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role(array['facility', 'owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;

  update public.requests
     set status = 'withdrawn', withdrawn_at = now()
   where id = p_request_id and status = 'pending';

  if not found then
    raise exception '承認待ちの依頼が見つかりません（すでに処理されている、または、存在しません）' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.withdraw_request(uuid)      from public, anon;
grant execute on function public.withdraw_request(uuid)     to authenticated;

-- ------------------------------------------------------------
-- テスト用
-- ------------------------------------------------------------

-- 氏名（最初の空白で姓と名に分ける）から、利用者を作って入所させる
create function private.admit_resident(
  p_name       text,
  p_furigana   text,
  p_floor      integer,
  p_room       integer,
  p_start_date date,
  p_start_meal public.meal_slot,
  p_profile    jsonb,
  p_allergy    jsonb
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_n  text := regexp_replace(btrim(p_name), '[[:space:]　]+', ' ', 'g');
  v_f  text := regexp_replace(btrim(coalesce(p_furigana, '')), '[[:space:]　]+', ' ', 'g');
  v_family text := split_part(v_n, ' ', 1);
  v_ffamily text := split_part(v_f, ' ', 1);
begin
  insert into public.residents (family_name, given_name, family_furigana, given_furigana, floor, room, allergy_status)
  values (
    v_family, btrim(substr(v_n, length(v_family) + 1)),
    nullif(v_ffamily, ''), nullif(btrim(substr(v_f, length(v_ffamily) + 1)), ''),
    p_floor, p_room, 'unconfirmed'
  )
  returning id into v_id;

  perform private.apply_request(
    'admission', v_id, p_start_date, p_start_meal, null, null,
    jsonb_build_object('profile', p_profile, 'allergy', p_allergy), null
  );
  return v_id;
end;
$$;

revoke all on function private.admit_resident(text, text, integer, integer, date, public.meal_slot, jsonb, jsonb)
  from public, anon, authenticated;

comment on function private.admit_resident(text, text, integer, integer, date, public.meal_slot, jsonb, jsonb) is
  'pgTAP の、テストデータ作成専用。アプリの経路（apply_request など）からは呼ばれない。';

-- ============================================================
-- 9. 余り（お残し）
-- ============================================================

-- 急な欠食などで余った食事（レトルト商品など）を、賞味期限つきで保管・記録する。
-- 業者の食事にアレルゲンが入っていたときに、保管してある余りを、代わりに出せるようにする。
-- 在庫管理ではなく、「余り」の記録。
--
--   ・登録・変更・使う・廃棄は、厨房とシステム管理者。介護施設は、閲覧のみ。
--   ・余りにも、アレルゲンを付ける。利用者と同じく、「未確認・なし・あり」を、必ず明示する。
--     「未確認」の余りは、誰にも使えない（安全として出さない）。
--   ・「食べられる人」の照合は、アレルゲンだけ（形態は使わない）。
--   ・使ったときは、いつ・誰に・何食かを記録し、数量を減らす。0 になったら、使い切りとして終了する。
--   ・廃棄も、いつ・誰が（何食）を記録して、終了する。終了しても、履歴は残る。
--   ・書き込みは、関数だけ（クライアントから、テーブルを直接変更できない）。

create table public.leftovers (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (length(btrim(name)) > 0),
  quantity         int not null check (quantity >= 0),       -- 残りの食数
  initial_quantity int not null check (initial_quantity > 0),
  expires_on       date not null,                            -- 賞味期限
  allergy_status   public.allergy_status not null,           -- 未確認 / なし / あり（明示的に選ぶ）
  reason           public.leftover_reason not null default 'other',
  note             text,
  status           public.leftover_status not null default 'active',
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  closed_at        timestamptz,                              -- 使い切り・廃棄の日時
  closed_by        uuid references public.profiles (id) on delete set null,
  close_note       text,                                     -- 廃棄の理由など
  updated_by       uuid references public.profiles (id) on delete set null,
  -- 終了していなければ、残りがある。使い切りなら、残りは 0。終了したら、終了の日時がある。
  constraint leftovers_closed_at_matches_status check ((status = 'active') = (closed_at is null)),
  constraint leftovers_active_has_quantity      check (status <> 'active' or quantity > 0),
  constraint leftovers_used_up_is_empty         check (status <> 'used_up' or quantity = 0),
  constraint leftovers_name_len_check       check (char_length(name) <= 100),
  constraint leftovers_note_len_check       check (note is null or char_length(note) <= 1000),
  constraint leftovers_close_note_len_check check (close_note is null or char_length(close_note) <= 1000)
);

comment on column public.leftovers.status is
  '余りの状態。唯一の正。closed_at は、active 以外のときだけ入る（leftovers_closed_at_matches_status）。';
comment on column public.leftovers.quantity is
  '残りの食数。更新経路は、use_leftover と update の RPC だけ。initial_quantity から leftover_uses を引いた値と一致する。';
create index leftovers_active_idx on public.leftovers (status, expires_on);
create trigger leftovers_set_updated_at
  before update on public.leftovers
  for each row execute function public.set_updated_at();
create trigger leftovers_set_updated_by
  before update on public.leftovers
  for each row execute function private.set_updated_by();

create table public.leftover_allergens (
  leftover_id  uuid not null references public.leftovers (id) on delete cascade,
  allergen_id  uuid not null references public.allergens (id),
  primary key (leftover_id, allergen_id)
);

-- 使った記録（いつ・誰に・何食・誰が記録したか）
create table public.leftover_uses (
  id           uuid primary key default gen_random_uuid(),
  leftover_id  uuid not null references public.leftovers (id) on delete cascade,
  resident_id  uuid not null references public.residents (id),
  quantity     int not null check (quantity > 0),
  used_at      timestamptz not null default now(),
  recorded_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  note         text,
  constraint leftover_uses_note_len_check check (note is null or char_length(note) <= 1000)
);

create index leftover_uses_leftover_idx on public.leftover_uses (leftover_id, used_at desc);
do $$
declare
  t text;
begin
  foreach t in array array['leftovers', 'leftover_allergens', 'leftover_uses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for select to authenticated
         using (public.is_active_user())',
      t || '_select', t);
  end loop;
end $$;

-- 今日（日本時間）、入所中か
create function public.leftover_in_residence(p_resident uuid, p_today date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.residency_periods rp
    where rp.resident_id = p_resident
      and rp.period && int8range(
        public.meal_slot_index(p_today, 'asa'),
        public.meal_slot_index(p_today, 'yoru'),
        '[]')
  )
$$;

revoke all on function public.leftover_in_residence(uuid, date)  from public, anon;
grant execute on function public.leftover_in_residence(uuid, date)  to authenticated;

-- この余りを、この利用者に出せるか（アレルゲンだけで判断する）
--   ok                   … 出せる
--   allergen             … 余りのアレルゲンに、利用者のアレルギーがある
--   resident_unconfirmed … 利用者のアレルギーが未確認
--   leftover_unconfirmed … 余りのアレルゲンが未確認（誰にも出せない）
--   not_in_residence     … 今日、入所中ではない
create function public.leftover_eligibility(
  p_leftover uuid,
  p_resident uuid,
  p_today    date default ((now() at time zone 'Asia/Tokyo')::date)
)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when not public.leftover_in_residence(p_resident, p_today) then 'not_in_residence'
    when l.allergy_status = 'unconfirmed' then 'leftover_unconfirmed'
    when r.allergy_status = 'unconfirmed' then 'resident_unconfirmed'
    when exists (
      select 1
      from public.leftover_allergens la
      join public.resident_allergens ra on ra.allergen_id = la.allergen_id
      where la.leftover_id = l.id and ra.resident_id = r.id
    ) then 'allergen'
    else 'ok'
  end
  from public.leftovers l, public.residents r
  where l.id = p_leftover and r.id = p_resident
$$;

revoke all on function public.leftover_eligibility(uuid, uuid, date) from public, anon;
grant execute on function public.leftover_eligibility(uuid, uuid, date) to authenticated;

-- 今日、入所中の利用者について、この余りを出せるか（食べられる人の表示に使う。検食の行は除く）
create function public.leftover_candidates(p_leftover_id uuid)
returns table (resident_id uuid, eligibility text)
language sql
stable
set search_path = ''
as $$
  select r.id, public.leftover_eligibility(p_leftover_id, r.id, (now() at time zone 'Asia/Tokyo')::date)
  from public.residents r
  where not r.is_tasting
    and public.leftover_in_residence(r.id, (now() at time zone 'Asia/Tokyo')::date)
$$;

revoke all on function public.leftover_candidates(uuid)          from public, anon;
grant execute on function public.leftover_candidates(uuid)          to authenticated;

-- 登録（厨房・システム管理者）
--   p_allergy: {"status": "unconfirmed"|"none"|"present", "allergen_ids": [...]}
create function public.register_leftover(
  p_name        text,
  p_quantity    int,
  p_expires_on  date,
  p_allergy     jsonb,
  p_reason      public.leftover_reason default 'other',
  p_note        text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id        uuid;
  v_status    public.allergy_status := nullif(p_allergy ->> 'status', '')::public.allergy_status;
  v_allergens uuid[] := array(select jsonb_array_elements_text(coalesce(p_allergy -> 'allergen_ids', '[]'::jsonb))::uuid);
begin
  if not public.has_role(array['kitchen', 'owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;
  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception '商品名を入力してください' using errcode = '23514';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception '数量（食数）は、1 以上にしてください' using errcode = '23514';
  end if;
  if p_expires_on is null then
    raise exception '賞味期限を入力してください' using errcode = '23502';
  end if;

  perform private.validate_allergy(v_status, v_allergens);

  insert into public.leftovers (name, quantity, initial_quantity, expires_on, allergy_status, reason, note)
  values (btrim(p_name), p_quantity, p_quantity, p_expires_on, v_status, coalesce(p_reason, 'other'), nullif(btrim(p_note), ''))
  returning id into v_id;

  insert into public.leftover_allergens (leftover_id, allergen_id)
  select v_id, x from unnest(v_allergens) as x;

  return v_id;
end;
$$;

revoke all on function public.register_leftover(text, int, date, jsonb, public.leftover_reason, text) from public, anon;
grant execute on function public.register_leftover(text, int, date, jsonb, public.leftover_reason, text) to authenticated;

-- 変更（厨房・システム管理者）: 終了していない余りだけ。アレルゲンは、置き換える。
create function public.update_leftover(
  p_id          uuid,
  p_name        text,
  p_quantity    int,
  p_expires_on  date,
  p_allergy     jsonb,
  p_reason      public.leftover_reason default 'other',
  p_note        text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status    public.allergy_status := nullif(p_allergy ->> 'status', '')::public.allergy_status;
  v_allergens uuid[] := array(select jsonb_array_elements_text(coalesce(p_allergy -> 'allergen_ids', '[]'::jsonb))::uuid);
begin
  if not public.has_role(array['kitchen', 'owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;
  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception '商品名を入力してください' using errcode = '23514';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception '数量（食数）は、1 以上にしてください' using errcode = '23514';
  end if;
  if p_expires_on is null then
    raise exception '賞味期限を入力してください' using errcode = '23502';
  end if;

  perform private.validate_allergy(v_status, v_allergens);

  update public.leftovers
     set name = btrim(p_name), quantity = p_quantity, expires_on = p_expires_on,
         allergy_status = v_status, reason = coalesce(p_reason, 'other'), note = nullif(btrim(p_note), '')
   where id = p_id and status = 'active';

  if not found then
    raise exception '変更できる余りが見つかりません（使い切り・廃棄済み、または、存在しません）' using errcode = 'P0002';
  end if;

  delete from public.leftover_allergens where leftover_id = p_id;
  insert into public.leftover_allergens (leftover_id, allergen_id)
  select p_id, x from unnest(v_allergens) as x;
end;
$$;

revoke all on function public.update_leftover(uuid, text, int, date, jsonb, public.leftover_reason, text) from public, anon;
grant execute on function public.update_leftover(uuid, text, int, date, jsonb, public.leftover_reason, text) to authenticated;

-- 使う（厨房・システム管理者）: 食べられない人には、使えない。いつ・誰に・何食を記録し、数量を減らす。
create function public.use_leftover(
  p_id          uuid,
  p_resident_id uuid,
  p_quantity    int default 1,
  p_note        text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_left     public.leftovers;
  v_elig     text;
  v_use      uuid;
  v_remain   int;
begin
  if not public.has_role(array['kitchen', 'owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception '使う数量（食数）は、1 以上にしてください' using errcode = '23514';
  end if;

  select * into v_left from public.leftovers
   where id = p_id
   for update;
  if not found then
    raise exception '余りが見つかりません' using errcode = 'P0002';
  end if;
  if v_left.status <> 'active' then
    raise exception 'この余りは、すでに使い切り・廃棄されています' using errcode = '23514';
  end if;
  if p_quantity > v_left.quantity then
    raise exception '残りは % 食です。それより多くは使えません', v_left.quantity using errcode = '23514';
  end if;
  if not exists (select 1 from public.residents where id = p_resident_id) then
    raise exception '利用者が見つかりません' using errcode = 'P0002';
  end if;

  -- 安全の確認（アレルゲンだけで判断する）。出せないときは、記録も数量の変更もしない。
  v_elig := coalesce(public.leftover_eligibility(p_id, p_resident_id), 'unknown');
  if v_elig <> 'ok' then
    raise exception '%', case v_elig
      when 'allergen'             then 'この利用者は、この余りのアレルゲンに、アレルギーがあるため、使えません'
      when 'resident_unconfirmed' then 'この利用者のアレルギーが未確認のため、使えません（確認が取れてから）'
      when 'leftover_unconfirmed' then 'この余りのアレルゲンが未確認のため、使えません（先に、アレルゲンを確認して、登録してください）'
      else '今日、入所中の利用者ではないため、使えません'
    end using errcode = '23514';
  end if;

  insert into public.leftover_uses (leftover_id, resident_id, quantity, note)
  values (p_id, p_resident_id, p_quantity, nullif(btrim(p_note), ''))
  returning id into v_use;

  v_remain := v_left.quantity - p_quantity;
  if v_remain = 0 then
    update public.leftovers
       set quantity = 0, status = 'used_up', closed_at = now(), closed_by = auth.uid()
     where id = p_id;
  else
    update public.leftovers set quantity = v_remain where id = p_id;
  end if;

  return v_use;
end;
$$;

revoke all on function public.use_leftover(uuid, uuid, int, text) from public, anon;
grant execute on function public.use_leftover(uuid, uuid, int, text) to authenticated;

-- 廃棄（厨房・システム管理者）: 終了にする。いつ・誰が・理由を記録する。
create function public.discard_leftover(p_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role(array['kitchen', 'owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;

  update public.leftovers
     set status = 'discarded', closed_at = now(), closed_by = auth.uid(), close_note = nullif(btrim(p_note), '')
   where id = p_id and status = 'active';

  if not found then
    raise exception '廃棄できる余りが見つかりません（すでに終了している、または、存在しません）' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.discard_leftover(uuid, text)       from public, anon;
grant execute on function public.discard_leftover(uuid, text)       to authenticated;

-- ============================================================
-- 10. 食札の印刷の記録
-- ============================================================

-- 食札は、使い回す。変更（期間限定の変更を含む）があったときだけ、刷り直す。
-- 「最後に刷った札の内容」と「これから使う札の内容」を比べて、違う人を、「要刷り直し」として出すために、
-- 刷った内容（札に書いた内容）を、記録する。
--
--   ・刷るのは、厨房とシステム管理者。記録も、同じ。介護施設は、閲覧のみ。
--   ・書き込みは、関数だけ（クライアントから、テーブルを直接変更できない）。

create table public.card_prints (
  id             uuid primary key default gen_random_uuid(),
  resident_id    uuid not null references public.residents (id) on delete cascade,
  printed_at     timestamptz not null default clock_timestamp(),  -- 同じトランザクションでも、刷った順に、並ぶ
  printed_by     uuid references public.profiles (id) on delete set null default auth.uid(),
  effective_from date not null,                 -- この札を、使い始める日
  content        jsonb not null,                -- 札に書いた内容（氏名・主食・副食・汁物・特記・食具 など）
  content_key    text not null,                 -- 内容の比較用（同じ内容なら、同じ文字列）
  constraint card_prints_content_key_len_check check (char_length(content_key) <= 2000)
);

create index card_prints_resident_idx on public.card_prints (resident_id, printed_at desc);
alter table public.card_prints enable row level security;
revoke all on public.card_prints from anon, authenticated;
grant select on public.card_prints to authenticated;
create policy card_prints_select
  on public.card_prints for select to authenticated
  using (public.is_active_user());

-- 利用者ごとの、最後に刷った記録
create function public.latest_card_prints()
returns setof public.card_prints
language sql
stable
set search_path = ''
as $$
  select distinct on (resident_id) *
  from public.card_prints
  order by resident_id, printed_at desc, id desc
$$;

revoke all on function public.latest_card_prints() from public, anon;
grant execute on function public.latest_card_prints() to authenticated;

-- 印刷した記録（厨房・システム管理者）。1 件の内容は、4096 バイトまで。
--   p_prints: [{"resident_id": "...", "effective_from": "YYYY-MM-DD", "content": {...}, "content_key": "..."}, ...]
create function public.record_card_prints(p_prints jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item  jsonb;
  v_res   uuid;
  v_date  date;
  v_count int := 0;
begin
  if not public.has_role(array['kitchen', 'owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;
  if p_prints is null or jsonb_typeof(p_prints) <> 'array' or jsonb_array_length(p_prints) = 0 then
    raise exception '記録する札がありません' using errcode = '23514';
  end if;
  if jsonb_array_length(p_prints) > 500 then
    raise exception '一度に記録できるのは、500 枚までです' using errcode = '23514';
  end if;

  for v_item in select * from jsonb_array_elements(p_prints) loop
    if octet_length(v_item::text) > 4096 then
      raise exception '札の記録のサイズが上限（4096 バイト）を超えています' using errcode = '23514';
    end if;

    if jsonb_typeof(v_item) <> 'object'
       or nullif(v_item ->> 'resident_id', '') is null
       or nullif(v_item ->> 'effective_from', '') is null
       or jsonb_typeof(v_item -> 'content') <> 'object'
       or nullif(v_item ->> 'content_key', '') is null then
      raise exception '札の記録の形式が正しくありません' using errcode = '23502';
    end if;

    v_res  := (v_item ->> 'resident_id')::uuid;
    v_date := (v_item ->> 'effective_from')::date;

    if not exists (select 1 from public.residents where id = v_res) then
      raise exception '利用者が見つかりません' using errcode = 'P0002';
    end if;

    insert into public.card_prints (resident_id, effective_from, content, content_key)
    values (v_res, v_date, v_item -> 'content', v_item ->> 'content_key');

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.record_card_prints(jsonb) from public, anon;
grant execute on function public.record_card_prints(jsonb) to authenticated;

-- ============================================================
-- 11. 通知（厨房・システム管理者が見る）
-- ============================================================

create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  kind         public.notification_kind not null,
  resident_id  uuid not null references public.residents (id) on delete cascade,
  request_id   uuid references public.requests (id) on delete set null,
  -- 表示に使う内容（氏名・部屋は、利用者から引く。ここには、持たない）
  payload      jsonb not null default '{}'::jsonb,
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default clock_timestamp()
);

create index notifications_created_idx on public.notifications (created_at desc);

create table public.notification_reads (
  notification_id uuid not null references public.notifications (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  read_at         timestamptz not null default now(),
  primary key (notification_id, user_id)
);

alter table public.notifications enable row level security;
alter table public.notification_reads enable row level security;
revoke all on public.notifications, public.notification_reads from anon, authenticated;
grant select on public.notifications, public.notification_reads to authenticated;
create policy notifications_select on public.notifications for select to authenticated
  using (public.has_role(array['kitchen', 'owner']::public.user_role[]));
create policy notification_reads_select on public.notification_reads for select to authenticated
  using (
    user_id = (select auth.uid())
    and public.is_active_user()
  );

-- 既読にする（p_ids を省略すると、すべて）
create function public.mark_notifications_read(p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not public.has_role(array['kitchen', 'owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;

  insert into public.notification_reads (notification_id, user_id)
  select n.id, auth.uid()
    from public.notifications n
   where p_ids is null or n.id = any (p_ids)
  on conflict do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

-- 未読の数（自分の分。厨房・システム管理者以外は 0）
create function public.unread_notification_count()
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer
    from public.notifications n
   where not exists (
     select 1 from public.notification_reads r where r.notification_id = n.id and r.user_id = auth.uid()
   )
$$;

revoke all on function public.unread_notification_count() from public, anon;
grant execute on function public.unread_notification_count() to authenticated;

-- Slack 通知のための、通知の取得
--
-- 依頼を送るのは介護施設だが、通知（notifications）を読めるのは、厨房とシステム管理者だけ（RLS）。
-- アプリが、依頼を送った直後に Slack へ通知するため、「その依頼で作られた通知」だけを、施設にも返す。
--   ・返すのは、通知の種類・利用者・内容（payload）だけ。payload には、日付・食事・依頼の種類など、
--     通知画面と同じ項目だけが入る（アレルゲンの中身や食事の形態は、入っていない）。
--   ・依頼の ID を知っている人だけが、その依頼の通知を引ける。
create function public.notification_for_request(p_request_id uuid)
returns table (kind public.notification_kind, resident_id uuid, payload jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_role(array['facility', 'kitchen', 'owner']::public.user_role[]) then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;

  return query
    select n.kind, n.resident_id, n.payload
      from public.notifications n
     where n.request_id = p_request_id
     order by n.created_at desc
     limit 1;
end;
$$;

revoke all on function public.notification_for_request(uuid) from public, anon;
grant execute on function public.notification_for_request(uuid) to authenticated;

-- ============================================================
-- 12. 監査ログ・提供記録
-- ============================================================

--   ・audit_logs: 追記専用。「誰が・いつ・何をしたか」（行の変更と、ログイン／ログアウト）。
--   ・meal_records: 日が終わるたびに、利用者ごと・毎食（朝・昼・夕）と、おやつの内容を、確定して残す。
--     「実際に配膳したか」の点呼ではなく、「その日の計画の、確定したスナップショット」。
--   ・どちらも、3 か月を過ぎたら、それぞれのアーカイブ表（*_archive）へ移す。
--   ・閲覧は、システム管理者（owner）だけ。クライアントからの書き込みは、できない。

-- ------------------------------------------------------------
-- 操作ログ
--   actor_name・staff_name は、操作時点のスナップショット（あとで表示名・職員名が変わっても、ログは変わらない）。FK は付けない。
--   record_id は、uuid の主キーがない表（設定）では、空になる（変更の中身は、old_data / new_data に残る）。
-- ------------------------------------------------------------

create table public.audit_logs (
  id           uuid primary key default gen_random_uuid(),
  table_name   text not null,
  record_id    uuid,
  action       text not null constraint audit_logs_action_check
               check (action in ('INSERT', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT')),
  actor_id     uuid references auth.users (id) on delete set null,
  old_data     jsonb,
  new_data     jsonb,
  created_at   timestamptz not null default now(),
  actor_name   text,
  actor_role   public.user_role,
  staff_id     uuid,
  staff_name   text,
  resident_id  uuid
);

comment on column public.audit_logs.actor_id is
  '操作した auth ユーザー。profiles ではなく auth.users を指す（profiles 自体の作成も監査するため）。';
comment on column public.audit_logs.actor_name is
  '操作したユーザーの表示名（profiles.display_name の、操作時点のスナップショット）。';
comment on column public.audit_logs.actor_role is
  '操作したユーザーのロール（操作時点のスナップショット）。';
comment on column public.audit_logs.staff_id is
  '依頼元の職員（職員マスタ staff の id）。依頼（requests）のように、職員を選んで行う操作だけに入る。FK は付けない。';
comment on column public.audit_logs.staff_name is
  '依頼元の職員の名前（staff.name の、操作時点のスナップショット）。';
comment on column public.audit_logs.resident_id is
  '操作の対象の利用者（利用者に関する操作だけ）。FK は付けない（利用者の氏名は、画面で、いまのデータから引く）。';

create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id, created_at desc);
create index audit_logs_resident_idx on public.audit_logs (resident_id, created_at desc)
  where resident_id is not null;

-- ------------------------------------------------------------
-- 提供記録
--   名前・部屋・階は、記録した時点のスナップショット。
--   meal は、meal_slot 型ではなく text（おやつ（snack）も、同じ表に入れる）。
-- ------------------------------------------------------------

create table public.meal_records (
  id             uuid primary key default gen_random_uuid(),
  meal_date      date not null,
  meal           text not null check (meal in ('asa', 'hiru', 'yoru', 'snack')),
  resident_id    uuid not null,
  resident_name  text not null,
  floor          integer,
  room           integer,
  -- served: 提供する計画だった／cancelled: 欠食（期間の欠食・基本食箋の「提供しない食事」）
  status         text not null check (status in ('served', 'cancelled')),
  staple_cooking text,
  staple_portion text,
  staple_grams   numeric(6, 1),
  side_form      text,
  soup_form      text,
  utensils       text[] not null default '{}',
  restrictions   text[] not null default '{}',
  allergy_status text,
  allergens      text[] not null default '{}',
  allergy_note   text,
  card_note      text,
  -- meal_plan() の issue（no_profile / no_portion / no_grams）。食箋が不完全だった食事の目印
  issue          text,
  created_at     timestamptz not null default now(),
  constraint meal_records_unique unique (resident_id, meal_date, meal)
);
comment on table public.meal_records is
  '食事の提供記録。日が終わるたびに、その日の計画（meal_plan / snack_plan）を、スナップショットで残す。おやつは、「あり」の日だけ。';
comment on column public.meal_records.meal is 'asa / hiru / yoru / snack（おやつ）';
comment on column public.meal_records.resident_id is '利用者。FK は付けない（記録は、利用者のデータに左右されない）';
create index meal_records_date_idx on public.meal_records (meal_date desc, resident_id);

-- ------------------------------------------------------------
-- アーカイブ（同じ列 + archived_at。FK は付けない）
-- ------------------------------------------------------------

create table public.audit_logs_archive (
  id           uuid primary key,
  table_name   text not null,
  record_id    uuid,
  action       text not null check (action in ('INSERT', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT')),
  actor_id     uuid,
  old_data     jsonb,
  new_data     jsonb,
  created_at   timestamptz not null,
  actor_name   text,
  actor_role   public.user_role,
  staff_id     uuid,
  staff_name   text,
  resident_id  uuid,
  archived_at  timestamptz not null default now()
);
comment on table public.audit_logs_archive is
  '3 か月を過ぎた audit_logs の、アーカイブ。private.archive_old_logs() が、毎日、移す。';
create index audit_logs_archive_created_idx on public.audit_logs_archive (created_at desc);
create table public.meal_records_archive (
  id             uuid primary key,
  meal_date      date not null,
  meal           text not null check (meal in ('asa', 'hiru', 'yoru', 'snack')),
  resident_id    uuid not null,
  resident_name  text not null,
  floor          integer,
  room           integer,
  status         text not null check (status in ('served', 'cancelled')),
  staple_cooking text,
  staple_portion text,
  staple_grams   numeric(6, 1),
  side_form      text,
  soup_form      text,
  utensils       text[] not null default '{}',
  restrictions   text[] not null default '{}',
  allergy_status text,
  allergens      text[] not null default '{}',
  allergy_note   text,
  card_note      text,
  issue          text,
  created_at     timestamptz not null,
  archived_at    timestamptz not null default now(),
  constraint meal_records_archive_unique unique (resident_id, meal_date, meal)
);
comment on table public.meal_records_archive is
  '3 か月を過ぎた meal_records の、アーカイブ。private.archive_old_logs() が、毎日、移す。';
create index meal_records_archive_date_idx on public.meal_records_archive (meal_date desc, resident_id);

-- ------------------------------------------------------------
-- アクセス権限と RLS
-- ------------------------------------------------------------

alter table public.audit_logs enable row level security;
revoke all on public.audit_logs from anon, authenticated;
grant select on public.audit_logs to authenticated;
create policy audit_logs_select
  on public.audit_logs for select to authenticated
  using (public.has_role(array['owner']::public.user_role[]));
alter table public.meal_records enable row level security;
alter table public.audit_logs_archive enable row level security;
alter table public.meal_records_archive enable row level security;
revoke all on public.meal_records from anon, authenticated;
revoke all on public.audit_logs_archive from anon, authenticated;
revoke all on public.meal_records_archive from anon, authenticated;
grant select on public.meal_records to authenticated;
grant select on public.audit_logs_archive to authenticated;
grant select on public.meal_records_archive to authenticated;
create policy meal_records_select
  on public.meal_records for select to authenticated
  using (public.has_role(array['owner']::public.user_role[]));
create policy audit_logs_archive_select
  on public.audit_logs_archive for select to authenticated
  using (public.has_role(array['owner']::public.user_role[]));
create policy meal_records_archive_select
  on public.meal_records_archive for select to authenticated
  using (public.has_role(array['owner']::public.user_role[]));

-- ------------------------------------------------------------
-- 関数
-- ------------------------------------------------------------

-- 操作したユーザーの名前・ロールを、挿入のときに入れる
--   行の変更のトリガーも、record_password_reset も、record_auth_event も、同じ経路で名前が入る。
--   actor_id は、profiles ではなく auth.users を指す（profiles 自体の作成も監査するため）。
create function private.audit_logs_fill_actor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.actor_id is not null and new.actor_name is null then
    select p.display_name, p.role
      into new.actor_name, new.actor_role
      from public.profiles p
     where p.id = new.actor_id;
  end if;
  return new;
end;
$$;

revoke all on function private.audit_logs_fill_actor() from public, anon, authenticated;

create trigger audit_logs_fill_actor
  before insert on public.audit_logs
  for each row execute function private.audit_logs_fill_actor();

-- 行の変更を記録するトリガー関数
--   ・主キーが uuid でない表（設定）でも落ちないようにする（record_id は空になる）
--   ・利用者（resident_id）と、依頼元の職員（staff_id / staff_name）を入れる
--   ・中身が変わらない UPDATE は、記録しない（updated_at / updated_by だけの変化は、変更とみなさない）
create function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  v_row jsonb := coalesce(v_new, v_old);
  v_rec uuid;
  v_resident uuid;
  v_staff uuid;
  v_staff_name text;
begin
  if tg_op = 'UPDATE' and (v_old - 'updated_at' - 'updated_by') = (v_new - 'updated_at' - 'updated_by') then
    return null;
  end if;

  v_rec := case
    when (v_row ->> 'id') ~* c_uuid then (v_row ->> 'id')::uuid
    when (v_row ->> 'leftover_id') ~* c_uuid then (v_row ->> 'leftover_id')::uuid
  end;

  v_resident := case
    when tg_table_name = 'residents' then v_rec
    when (v_row ->> 'resident_id') ~* c_uuid then (v_row ->> 'resident_id')::uuid
  end;

  if (v_row ->> 'requested_by_staff_id') ~* c_uuid then
    v_staff := (v_row ->> 'requested_by_staff_id')::uuid;
    select s.name into v_staff_name from public.staff s where s.id = v_staff;
  end if;

  insert into public.audit_logs (
    table_name, record_id, action, actor_id, old_data, new_data,
    resident_id, staff_id, staff_name
  ) values (
    tg_table_name, v_rec, tg_op, auth.uid(), v_old, v_new,
    v_resident, v_staff, v_staff_name
  );
  return null;
end;
$$;

revoke all on function private.audit_row_change() from public, anon, authenticated;

-- 操作ログ: URL を含めずに、設定（INSERT / UPDATE）と解除（DELETE）だけを残す
create function private.slack_settings_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (table_name, action, actor_id, new_data)
  values ('slack_settings', tg_op, auth.uid(), '{}'::jsonb);
  return null;
end;
$$;

revoke all on function private.slack_settings_audit() from public, anon, authenticated;

-- ログイン / ログアウトの記録
--   アプリのサーバーが、ログインの成功直後と、ログアウトの直前に呼ぶ（本人のセッションで）。
--   呼べるのは、有効なユーザーだけ。他人の分は記録できない（常に auth.uid() の本人）。
create function public.record_auth_event(p_event text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'この操作を行う権限がありません' using errcode = '42501';
  end if;
  if p_event is null or p_event not in ('login', 'logout') then
    raise exception '記録する操作の種類が正しくありません' using errcode = '22023';
  end if;

  insert into public.audit_logs (table_name, record_id, action, actor_id)
  values ('auth.users', v_uid, upper(p_event), v_uid);
end;
$$;

revoke all on function public.record_auth_event(text) from public, anon;
grant execute on function public.record_auth_event(text) to authenticated;

-- 提供記録を残す（日が終わったあと、毎日）
--   p_date を指定すると、その 1 日だけ。省略すると、「最後に記録した日の翌日 〜 昨日（JST）」を埋める
--   （定期処理が、数日、止まっていても、追いつく。さかのぼるのは、最大 7 日）。
--   すでにある行は、変えない（確定したスナップショットを、あとから書き換えない）。
--   終わっていない日（今日・未来）は、記録できない（途中の内容が、確定してしまうため）。
--   返す値は、追加した行数。
create function private.record_daily_meals(p_date date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Tokyo')::date;
  v_from  date;
  v_to    date;
  v_day   date;
  v_total integer := 0;
  v_n     integer;
begin
  if p_date is not null then
    if p_date >= v_today then
      raise exception '提供記録は、終わった日（昨日まで）だけ記録できます' using errcode = '22023';
    end if;
    v_from := p_date;
    v_to := p_date;
  else
    v_to := v_today - 1;
    v_from := greatest(
      coalesce((select max(meal_date) from public.meal_records) + 1, v_to),
      v_to - 6
    );
  end if;

  for v_day in select g::date from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') as g loop
    -- 朝・昼・夕
    insert into public.meal_records (
      meal_date, meal, resident_id, resident_name, floor, room, status,
      staple_cooking, staple_portion, staple_grams, side_form, soup_form,
      utensils, restrictions, allergy_status, allergens, allergy_note, card_note, issue
    )
    select
      mp.plan_date, mp.meal::text, r.id, r.name, r.floor, r.room,
      case when mp.cancelled then 'cancelled' else 'served' end,
      -- 欠食の食事は、内容を残さない（出していないので）
      case when mp.cancelled then null else ct.name end,
      case when mp.cancelled then null else ps.name end,
      case when mp.cancelled then null else spt.grams end,
      case when mp.cancelled then null else sf.name end,
      case when mp.cancelled then null else so.name end,
      case when mp.cancelled then '{}'::text[] else coalesce((
        select array_agg(u.name order by u.sort_order, u.name)
          from public.diet_profile_utensils du
          join public.utensils u on u.id = du.utensil_id
         where du.diet_profile_id = mp.diet_profile_id
      ), '{}'::text[]) end,
      case when mp.cancelled then '{}'::text[] else coalesce((
        select array_agg(rs.name order by rs.sort_order, rs.name)
          from public.diet_profile_restrictions dr
          join public.restrictions rs on rs.id = dr.restriction_id
         where dr.diet_profile_id = mp.diet_profile_id
      ), '{}'::text[]) end,
      r.allergy_status::text,
      coalesce((
        select array_agg(a.name order by a.sort_order, a.name)
          from public.resident_allergens ra
          join public.allergens a on a.id = ra.allergen_id
         where ra.resident_id = r.id
      ), '{}'::text[]),
      r.allergy_note,
      case when mp.cancelled then null else dp.card_note end,
      mp.issue
    from public.meal_plan(v_day, v_day) mp
    join public.residents r on r.id = mp.resident_id
    left join public.cooking_types ct on ct.id = mp.staple_cooking_type_id
    left join public.portion_sizes ps on ps.id = mp.staple_portion_size_id
    left join public.staple_portions spt
      on spt.cooking_type_id = mp.staple_cooking_type_id and spt.portion_size_id = mp.staple_portion_size_id
    left join public.side_forms sf on sf.id = mp.side_form_id
    left join public.soup_forms so on so.id = mp.soup_form_id
    left join public.diet_profiles dp on dp.id = mp.diet_profile_id
    on conflict (resident_id, meal_date, meal) do nothing;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;

    -- おやつ（「あり」の人だけ。なしの日は、行を作らない）
    insert into public.meal_records (
      meal_date, meal, resident_id, resident_name, floor, room, status,
      allergy_status, allergens, allergy_note
    )
    select
      sn.plan_date, 'snack', r.id, r.name, r.floor, r.room, 'served',
      r.allergy_status::text,
      coalesce((
        select array_agg(a.name order by a.sort_order, a.name)
          from public.resident_allergens ra
          join public.allergens a on a.id = ra.allergen_id
         where ra.resident_id = r.id
      ), '{}'::text[]),
      r.allergy_note
    from public.snack_plan(v_day, v_day) sn
    join public.residents r on r.id = sn.resident_id
    where sn.snack
    on conflict (resident_id, meal_date, meal) do nothing;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;

  return v_total;
end;
$$;

revoke all on function private.record_daily_meals(date) from public, anon, authenticated;

-- 3 か月を過ぎたログを、アーカイブへ移す（毎日）
--   境界は、日本時間の日付（今日の 0:00 の、p_months か月前）。それより前のものを移す。
--   削除と挿入は、1 つの文（CTE）で行う（途中で止まっても、消えるだけで、アーカイブに無い、にならない）。
--   audit_logs は、クライアントからは、削除できない。削除できるのは、この関数（と、cron）だけ。
create function private.archive_old_logs(p_months integer default 3)
returns table (audit_logs_moved bigint, meal_records_moved bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff timestamptz;
  v_audit  bigint;
  v_meals  bigint;
begin
  if p_months is null or p_months < 0 then
    raise exception '保存期間（月）は、0 以上で指定してください' using errcode = '22023';
  end if;

  v_cutoff := (date_trunc('day', now() at time zone 'Asia/Tokyo') - make_interval(months => p_months))
              at time zone 'Asia/Tokyo';

  with moved as (
    delete from public.audit_logs where created_at < v_cutoff returning *
  ), inserted as (
    insert into public.audit_logs_archive (
      id, table_name, record_id, action, actor_id, old_data, new_data, created_at,
      actor_name, actor_role, staff_id, staff_name, resident_id
    )
    select
      id, table_name, record_id, action, actor_id, old_data, new_data, created_at,
      actor_name, actor_role, staff_id, staff_name, resident_id
    from moved
    returning 1
  )
  select count(*) into v_audit from inserted;

  with moved as (
    delete from public.meal_records
     where meal_date < (v_cutoff at time zone 'Asia/Tokyo')::date
    returning *
  ), inserted as (
    insert into public.meal_records_archive (
      id, meal_date, meal, resident_id, resident_name, floor, room, status,
      staple_cooking, staple_portion, staple_grams, side_form, soup_form,
      utensils, restrictions, allergy_status, allergens, allergy_note, card_note, issue, created_at
    )
    select
      id, meal_date, meal, resident_id, resident_name, floor, room, status,
      staple_cooking, staple_portion, staple_grams, side_form, soup_form,
      utensils, restrictions, allergy_status, allergens, allergy_note, card_note, issue, created_at
    from moved
    returning 1
  )
  select count(*) into v_meals from inserted;

  return query select v_audit, v_meals;
end;
$$;

revoke all on function private.archive_old_logs(integer) from public, anon, authenticated;

-- ============================================================
-- 13. 初期データ
-- ============================================================

-- ここで 1 回だけ投入する。あとから、画面で変更できる。
-- 施設ごとに違うもの（独自の食具・制限・副食・アレルゲンなど）は、入れない。画面（マスタ）で足す。
-- 監査のトリガーより前に入れるので、操作ログには残らない。

-- 炊き方（米を使わない主食も含む）
insert into public.cooking_types (name, is_rice, card_label, color, sort_order) values
  ('普通',       true,  '普通',       '#FFFFFF', 10),
  ('軟飯',       true,  '軟飯',       '#BFDBFE', 20),
  ('粥',         true,  '粥',         '#FEF08A', 30),
  ('ミキサー',   true,  'ミキサー',   '#FBCFE8', 40),
  ('洋食セット', false, '洋食セット', '#E5E7EB', 50),
  ('パンのみ',   false, 'パンのみ',   '#E5E7EB', 60);

-- 量
insert into public.portion_sizes (name, card_label, sort_order) values
  ('少なめ', '小', 10),
  ('普通',   '',   20),
  ('大盛り', '大', 30);

-- 提供量（炊飯前の米の g）。まず 4 つの炊き方すべて同じ値で始める。
insert into public.staple_portions (cooking_type_id, portion_size_id, grams)
select c.id, s.id,
       case s.name when '少なめ' then 120 when '普通' then 160 else 180 end
from public.cooking_types c
cross join public.portion_sizes s
where c.is_rice;

-- 副食の形態
insert into public.side_forms (name, card_label, color, sort_order, is_none) values
  ('普通',     '普通',     '#FFFFFF', 10, false),
  ('乱',       '乱',       '#E5E7EB', 20, false),
  ('きざみ',   'きざみ',   '#BBF7D0', 30, false),
  ('ミキサー', 'ミキサー', '#FBCFE8', 40, false),
  ('副食なし', 'なし',     '#FFFFFF', 90, true);

-- 汁物の形態（具あり は、食札に「普通」と表示する）
insert into public.soup_forms (name, card_label, color, sort_order, is_none) values
  ('具あり',   '普通',     '#FFFFFF', 10, false),
  ('乱きざみ', '乱きざみ', '#E5E7EB', 20, false),
  ('具無し',   '具無し',   '#FED7AA', 30, false),
  ('汁なし',   'なし',     '#FFFFFF', 90, true);

-- 食具
insert into public.utensils (name, sort_order) values
  ('はし',     10),
  ('スプーン', 20),
  ('フォーク', 30);

-- 制限（形態とは別のタグ）
insert into public.restrictions (name, sort_order) values
  ('魚禁', 10),
  ('肉禁', 20);

-- アレルゲン: 食品表示基準で国が指定している品目
--   特定原材料（表示義務）9 品目、特定原材料に準ずるもの（表示推奨）20 品目。
--   国の改正で品目が変わったときは、新しいマイグレーションで追加する。
insert into public.allergens (name, category, sort_order) values
  ('卵',                'mandatory',    10),
  ('乳',                'mandatory',    20),
  ('小麦',              'mandatory',    30),
  ('そば',              'mandatory',    40),
  ('落花生',            'mandatory',    50),
  ('えび',              'mandatory',    60),
  ('かに',              'mandatory',    70),
  ('くるみ',            'mandatory',    80),
  ('カシューナッツ',    'mandatory',    90),
  ('アーモンド',        'recommended', 110),
  ('あわび',            'recommended', 120),
  ('いか',              'recommended', 130),
  ('いくら',            'recommended', 140),
  ('オレンジ',          'recommended', 150),
  ('キウイフルーツ',    'recommended', 170),
  ('牛肉',              'recommended', 180),
  ('ごま',              'recommended', 190),
  ('さけ',              'recommended', 200),
  ('さば',              'recommended', 210),
  ('大豆',              'recommended', 220),
  ('鶏肉',              'recommended', 230),
  ('バナナ',            'recommended', 240),
  ('ピスタチオ',        'recommended', 245),
  ('豚肉',              'recommended', 250),
  ('マカダミアナッツ',  'recommended', 260),
  ('もも',              'recommended', 270),
  ('やまいも',          'recommended', 280),
  ('りんご',            'recommended', 290),
  ('ゼラチン',          'recommended', 300);

-- 施設の設定（1 行）。名前は、初回設定（setup_first_owner）で決める。1 合 = 150 g。
insert into public.app_settings (name) values ('（未設定）');

-- 依頼の締切: 1 段目は 5 日前の 15 時、2 段目は 2 日前の 15 時
insert into public.deadline_rules (stage, days_before, hour) values (1, 5, 15), (2, 2, 15);

-- 食事の提供時刻
insert into public.meal_serve_times (meal, serve_time)
values ('asa', '07:30'), ('hiru', '12:00'), ('yoru', '18:00');

-- 検食の行（利用者の 1 行として持つ）。食箋は、主食が「普通・普通」、副食・汁物は先頭の形態。
do $$
declare
  v_id    uuid;
  v_today date := (now() at time zone 'Asia/Tokyo')::date;
begin
  insert into public.residents (family_name, given_name, allergy_status, is_tasting)
  values ('検食', '', 'none', true)
  returning id into v_id;

  insert into public.residency_periods (resident_id, start_date, start_meal)
  values (v_id, v_today, 'asa');

  insert into public.diet_profiles (
    resident_id, valid_from, valid_from_meal,
    staple_cooking_type_id, staple_portion_size_id, side_form_id, soup_form_id
  )
  select v_id, v_today, 'asa', c.id, p.id,
         (select id from public.side_forms where not is_none order by sort_order limit 1),
         (select id from public.soup_forms where not is_none order by sort_order limit 1)
  from public.cooking_types c, public.portion_sizes p
  where c.name = '普通' and p.name = '普通';
end;
$$;

-- ============================================================
-- 14. 監査のトリガー（初期データより後に作る）
-- ============================================================

create trigger residents_audit_log
  after insert or update or delete on public.residents
  for each row execute function private.audit_row_change();
create trigger leftovers_audit_log
  after insert or update or delete on public.leftovers
  for each row execute function private.audit_row_change();
create trigger leftover_allergens_audit_log
  after insert or update or delete on public.leftover_allergens
  for each row execute function private.audit_row_change();
create trigger profiles_audit_log
  after insert or update or delete on public.profiles
  for each row execute function private.audit_row_change();
create trigger requests_audit_log
  after insert or update or delete on public.requests
  for each row execute function private.audit_row_change();
create trigger staff_audit_log
  after insert or update or delete on public.staff
  for each row execute function private.audit_row_change();
create trigger cooking_types_audit_log
  after insert or update or delete on public.cooking_types
  for each row execute function private.audit_row_change();
create trigger portion_sizes_audit_log
  after insert or update or delete on public.portion_sizes
  for each row execute function private.audit_row_change();
create trigger side_forms_audit_log
  after insert or update or delete on public.side_forms
  for each row execute function private.audit_row_change();
create trigger soup_forms_audit_log
  after insert or update or delete on public.soup_forms
  for each row execute function private.audit_row_change();
create trigger utensils_audit_log
  after insert or update or delete on public.utensils
  for each row execute function private.audit_row_change();
create trigger restrictions_audit_log
  after insert or update or delete on public.restrictions
  for each row execute function private.audit_row_change();
create trigger allergens_audit_log
  after insert or update or delete on public.allergens
  for each row execute function private.audit_row_change();
create trigger staple_portions_audit_log
  after insert or update or delete on public.staple_portions
  for each row execute function private.audit_row_change();
create trigger app_settings_audit_log
  after insert or update or delete on public.app_settings
  for each row execute function private.audit_row_change();
create trigger deadline_rules_audit_log
  after insert or update or delete on public.deadline_rules
  for each row execute function private.audit_row_change();
create trigger meal_serve_times_audit_log
  after insert or update or delete on public.meal_serve_times
  for each row execute function private.audit_row_change();
create trigger slack_settings_audit_log
  after insert or update or delete on public.slack_settings
  for each row execute function private.slack_settings_audit();

-- ============================================================
-- 15. 定期処理（pg_cron。時刻は UTC）
-- ============================================================

-- 毎日 0:10（日本時間）: 前日の食事の提供記録を確定
select cron.schedule('record-daily-meals', '10 15 * * *', $$select private.record_daily_meals()$$);

-- 毎日 3:00（日本時間）: 3 か月を過ぎた操作ログ・提供記録を、アーカイブへ移す
select cron.schedule('archive-old-logs', '0 18 * * *', $$select private.archive_old_logs()$$);
