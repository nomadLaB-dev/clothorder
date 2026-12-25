-- 変更依頼のキャンセル料（ステータス・食数・金額・メモ）の記録と更新
--
-- 方針:
--   * キャンセル料の状況は public.cancellation_fee_status（checking / none / incurred）で表し、未設定は null。
--   * 承認（approve_request）のときに任意で同時に記録でき、承認済みの依頼は後から
--     update_request_cancellation_fee で更新できる（厨房・システム管理者のみ）。
--   * 2 段目の締切を過ぎた急な退所（自動反映）は、作成時に cancellation_fee_status = 'checking' を
--     自動で付けて、厨房の確認一覧に載せる。
--   * 既存の 1 引数の approve_request(uuid) 呼び出しとの後方互換を保つため、古い 1 引数版を drop して
--     既定値つき 5 引数版に置き換える（オーバーロードの曖昧さを防ぐ）。
--   * 既存の reject_request は互換性のためそのまま残す。

-- ============================================================
-- 1. Enum と public.requests の列・制約・インデックス
-- ============================================================

create type public.cancellation_fee_status as enum ('checking', 'none', 'incurred');

alter table public.requests
  add column cancellation_fee_status     public.cancellation_fee_status,
  add column cancellation_fee_meals      integer,
  add column cancellation_fee_yen        integer,
  add column cancellation_fee_note       text,
  add column cancellation_fee_updated_by uuid,
  add column cancellation_fee_updated_at timestamptz,
  add constraint requests_cancellation_fee_meals_check
    check (cancellation_fee_meals is null or (cancellation_fee_meals >= 1 and cancellation_fee_meals <= 100)),
  add constraint requests_cancellation_fee_yen_check
    check (cancellation_fee_yen is null or (cancellation_fee_yen >= 0 and cancellation_fee_yen <= 1000000)),
  add constraint requests_cancellation_fee_note_len_check
    check (cancellation_fee_note is null or char_length(cancellation_fee_note) <= 1000),
  add constraint requests_cancellation_fee_updated_by_fkey
    foreign key (cancellation_fee_updated_by) references public.profiles (id) on delete set null,
  add constraint requests_cancellation_fee_consistency_check
    check (
      (cancellation_fee_status is null
        and cancellation_fee_meals is null
        and cancellation_fee_yen is null
        and cancellation_fee_note is null)
      or (cancellation_fee_status in ('checking', 'none')
        and cancellation_fee_meals is null
        and cancellation_fee_yen is null)
      or (cancellation_fee_status = 'incurred')
    );

comment on column public.requests.cancellation_fee_status is
  'キャンセル料の状況。null = 未設定、checking = 確認中、none = なし、incurred = 発生';
comment on column public.requests.cancellation_fee_meals is
  'キャンセル料の対象食数（1〜100）。cancellation_fee_status = incurred のときだけ指定可';
comment on column public.requests.cancellation_fee_yen is
  'キャンセル料の金額（円、0〜1000000）。cancellation_fee_status = incurred のときだけ指定可';
comment on column public.requests.cancellation_fee_note is
  'キャンセル料の補足メモ（1000 文字まで）。cancellation_fee_status が非 null のとき指定可';
comment on column public.requests.cancellation_fee_updated_by is
  'キャンセル料を最後に更新したユーザー（システム自動フラグ時は null）';
comment on column public.requests.cancellation_fee_updated_at is
  'キャンセル料を最後に更新した日時';

create index requests_cancellation_fee_idx
  on public.requests (cancellation_fee_status, start_date, end_date, created_at desc)
  where cancellation_fee_status is not null;

-- 注意: public.requests には初期スキーマでテーブル単位の
-- `grant select on public.requests to authenticated;` が設定されているため、
-- 追加列も自動的に authenticated から SELECT 可能（直接 INSERT/UPDATE/DELETE は不可）。

-- ============================================================
-- 2. キャンセル料の入力検証・正規化（内部ヘルパー）
-- ============================================================

create function private.normalize_cancellation_fee(
  p_status public.cancellation_fee_status,
  p_meals  integer,
  p_yen    integer,
  p_note   text
)
returns table (
  fee_status public.cancellation_fee_status,
  fee_meals  integer,
  fee_yen    integer,
  fee_note   text
)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_meals integer;
  v_yen   integer;
  v_note  text := nullif(btrim(p_note), '');
begin
  if p_status is null then
    return query select null::public.cancellation_fee_status, null::integer, null::integer, null::text;
    return;
  end if;

  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'キャンセル料メモが長すぎます（1000 文字までです）' using errcode = '23514';
  end if;

  if p_status in ('checking', 'none') then
    v_meals := null;
    v_yen   := null;
  else
    v_meals := p_meals;
    v_yen   := p_yen;
    if v_meals is not null and (v_meals < 1 or v_meals > 100) then
      raise exception 'キャンセル料の対象食数は、1〜100 の範囲で指定してください' using errcode = '23514';
    end if;
    if v_yen is not null and (v_yen < 0 or v_yen > 1000000) then
      raise exception 'キャンセル料（円）は、0〜1000000 の範囲で指定してください' using errcode = '23514';
    end if;
  end if;

  return query select p_status, v_meals, v_yen, v_note;
end;
$$;

revoke all on function private.normalize_cancellation_fee(public.cancellation_fee_status, integer, integer, text)
  from public, anon, authenticated;

-- ============================================================
-- 3. 急な退所（2 段目の締切超過・自動反映）の自動フラグ付け
-- ============================================================

create or replace function private.insert_request(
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
  v_id              uuid;
  v_target          date;
  v_auto            boolean := not private.requires_approval(p_kind);
  v_deadline_status text;
  v_before          jsonb;
  v_after           jsonb;
  v_is_new          boolean;
  v_withdrawn       integer := 0;
  v_extra           jsonb := '{}'::jsonb;
  v_notif_kind      public.notification_kind;
  v_start_date      date := p_start_date;
  v_start_meal      public.meal_slot := p_start_meal;
  v_end_date        date := p_end_date;
  v_end_meal        public.meal_slot := p_end_meal;
  v_slot            record;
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

  v_deadline_status := private.deadline_status(v_target, now());

  insert into public.requests (
    resident_id, kind, start_date, start_meal, end_date, end_meal,
    payload, memo, requested_by_staff_id, deadline_status,
    cancellation_fee_status, cancellation_fee_updated_at
  ) values (
    p_resident, p_kind, v_start_date, v_start_meal, v_end_date, v_end_meal,
    coalesce(p_payload, '{}'::jsonb),
    nullif(btrim(p_memo), ''), p_requested_by,
    v_deadline_status,
    case when v_auto and p_kind = 'discharge' and v_deadline_status = 'past_second'
         then 'checking'::public.cancellation_fee_status
         else null end,
    case when v_auto and p_kind = 'discharge' and v_deadline_status = 'past_second'
         then now()
         else null end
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

-- ============================================================
-- 4. approve_request の拡張（既定値つき 5 引数。1 引数呼び出しと後方互換）
-- ============================================================

drop function public.approve_request(uuid);

create function public.approve_request(
  p_request_id              uuid,
  p_cancellation_fee_status public.cancellation_fee_status default null,
  p_cancellation_fee_meals  integer default null,
  p_cancellation_fee_yen    integer default null,
  p_cancellation_fee_note   text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.requests;
  v_fee record;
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

  select * into v_fee
    from private.normalize_cancellation_fee(
      p_cancellation_fee_status,
      p_cancellation_fee_meals,
      p_cancellation_fee_yen,
      p_cancellation_fee_note
    );

  perform private.apply_request(
    v_req.kind, v_req.resident_id, v_req.start_date, v_req.start_meal,
    v_req.end_date, v_req.end_meal, v_req.payload, v_req.id
  );

  update public.requests
     set status                      = 'approved',
         reviewed_by                 = auth.uid(),
         reviewed_at                 = now(),
         cancellation_fee_status     = v_fee.fee_status,
         cancellation_fee_meals      = v_fee.fee_meals,
         cancellation_fee_yen        = v_fee.fee_yen,
         cancellation_fee_note       = v_fee.fee_note,
         cancellation_fee_updated_by = case when v_fee.fee_status is not null then auth.uid() else null end,
         cancellation_fee_updated_at = case when v_fee.fee_status is not null then now() else null end
   where id = v_req.id;
end;
$$;

revoke all on function public.approve_request(uuid, public.cancellation_fee_status, integer, integer, text)
  from public, anon;
grant execute on function public.approve_request(uuid, public.cancellation_fee_status, integer, integer, text)
  to authenticated;

-- ============================================================
-- 5. 承認済み依頼のキャンセル料を更新する RPC
-- ============================================================

create function public.update_request_cancellation_fee(
  p_request_id              uuid,
  p_cancellation_fee_status public.cancellation_fee_status,
  p_cancellation_fee_meals  integer default null,
  p_cancellation_fee_yen    integer default null,
  p_cancellation_fee_note   text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.requests;
  v_fee record;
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
  if v_req.status <> 'approved' then
    raise exception '承認済みの依頼だけキャンセル料を更新できます' using errcode = '23514';
  end if;

  select * into v_fee
    from private.normalize_cancellation_fee(
      p_cancellation_fee_status,
      p_cancellation_fee_meals,
      p_cancellation_fee_yen,
      p_cancellation_fee_note
    );

  update public.requests
     set cancellation_fee_status     = v_fee.fee_status,
         cancellation_fee_meals      = v_fee.fee_meals,
         cancellation_fee_yen        = v_fee.fee_yen,
         cancellation_fee_note       = v_fee.fee_note,
         cancellation_fee_updated_by = case when v_fee.fee_status is not null then auth.uid() else null end,
         cancellation_fee_updated_at = case when v_fee.fee_status is not null then now() else null end
   where id = v_req.id;
end;
$$;

revoke all on function public.update_request_cancellation_fee(uuid, public.cancellation_fee_status, integer, integer, text)
  from public, anon;
grant execute on function public.update_request_cancellation_fee(uuid, public.cancellation_fee_status, integer, integer, text)
  to authenticated;
