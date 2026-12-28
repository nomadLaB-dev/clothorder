-- 依頼元を、ログインアカウントにする（職員マスタからの選択を任意にする）
--
-- 方針:
--   * 依頼元は、依頼を送ったアカウント（requests.created_by）。新しい依頼には、職員を指定しない。
--   * p_requested_by は default null にするだけで、引数の名前と順は変えない（職員を指定する呼び出しも、そのまま動く）。
--   * 過去の依頼・アレルギー履歴・操作ログは、書き換えない。staff テーブルとデータは残す。
--   * 過去の依頼の職員は、staff.profile_id でアカウントに紐付けられる（表示だけに使う。created_by は上書きしない）。

-- ============================================================
-- 1. 職員とアカウントの紐付け
-- ============================================================

-- クライアントへの書き込み権限は付けない（staff の insert / update の権限は、列を指定している）
alter table public.staff
  add column profile_id uuid references public.profiles (id) on delete set null;

comment on column public.staff.profile_id is
  '過去の依頼の依頼元（職員）に対応するアカウント。管理者が SQL で設定する';

-- ============================================================
-- 2. 依頼の関数: 依頼元の職員を任意にする
--    （insert_request は 20261225000000_cancellation_fees.sql の版が元）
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
  -- 依頼元の職員は任意（依頼元は、依頼を送ったアカウント = created_by）。指定があるときだけ確認する
  if p_requested_by is not null then
    perform private.require_staff(p_requested_by);
  end if;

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

create or replace function public.submit_new_resident(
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
  p_requested_by    uuid default null,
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
  if p_requested_by is not null then
    perform private.require_staff(p_requested_by);
  end if;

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

create or replace function public.submit_request(
  p_kind         public.request_kind,
  p_resident_id  uuid,
  p_requested_by uuid default null,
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
