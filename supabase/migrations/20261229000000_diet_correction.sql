-- ============================================================
-- 基本食箋の訂正: 同じ開始の日・食事の版を、重ねて作れるようにする
--
--   ・承認済み（または入所時に登録した）基本食箋が間違っていたとき、同じ開始で出し直せるようにする。
--   ・古い版は消さずに残す。同じ開始の版が複数あるときは、後から作った（反映した）版を使う。
--   ・置き換えられるのは、その版が反映されたあとに送った依頼だけ。承認待ちで並んでいた依頼は、
--     これまでどおり、後から承認するほうを断る（承認の順番で、古い内容が残らないように）。
-- ============================================================

drop index public.diet_profiles_resident_version_key;

-- 版と依頼の前後関係を使うので、同じトランザクションの中でも、作った順に時刻が進むようにする
alter table public.diet_profiles alter column created_at set default clock_timestamp();
alter table public.requests      alter column created_at set default clock_timestamp();

-- 食箋の計算: 同じ開始の版があるときは、後から作った版を使う（それ以外は、変えていない）
create or replace function public.meal_plan(p_from date, p_to date)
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
               d0.created_at desc,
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

-- 依頼の反映: 基本食箋の変更に、「反映より前に送った依頼では置き換えない」検査を足す（それ以外は、変えていない）
create or replace function private.apply_request(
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
      -- 同じ開始の版は、訂正として重ねられる。ただし、この依頼を送ったあとに反映された版は、置き換えない。
      -- 同時の承認が、両方とも通らないように、利用者の行で順番を待つ。
      -- （送信時の試し反映は p_request_id が null なので、この検査には当たらない）
      perform 1 from public.residents where id = p_resident for no key update;
      if exists (
        select 1 from public.diet_profiles d
         where d.resident_id = p_resident
           and d.exception_id is null
           and d.valid_from_slot = public.meal_slot_index(p_start_date, p_start_meal)
           and d.created_at > (select r.created_at from public.requests r where r.id = p_request_id)
      ) then
        raise exception '同じ内容が、すでに登録されています' using errcode = '23505';
      end if;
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
