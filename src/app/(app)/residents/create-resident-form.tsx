"use client";

import { useActionState, useId, useState } from "react";
import type { ServeTimes } from "@/lib/meals/serve-times";
import { FLOOR_MAX, FLOOR_MIN, ROOM_MAX, ROOM_MIN } from "@/lib/diet/rooms";
import { createResidentAction, type FormState } from "./actions";
import { RequesterField, type StaffOption } from "../requester-field";
import { StayTimeInput } from "../requests/stay-time-input";
import { AllergyFields, type AllergenOption } from "./allergy-fields";
import { DietProfileFields, type DietFieldOptions } from "./diet-profile-fields";
import { SnackAdmissionField } from "./snack-admission-field";
import { IntegerInput } from "./integer-input";
import { TastingField } from "./tasting-field";

const initial: FormState = { error: null };

export function CreateResidentForm({
  options,
  allergens,
  staff,
  today,
  serveTimes,
}: {
  options: DietFieldOptions;
  allergens: AllergenOption[];
  staff: StaffOption[];
  today: string;
  serveTimes: ServeTimes;
}) {
  const uid = useId();
  const [state, formAction, pending] = useActionState(createResidentAction, initial);
  const [startDate, setStartDate] = useState(today);

  const familyNameId = `${uid}-family_name`;
  const givenNameId = `${uid}-given_name`;
  const familyFuriganaId = `${uid}-family_furigana`;
  const givenFuriganaId = `${uid}-given_furigana`;
  const birthDateId = `${uid}-birth_date`;
  const roomId = `${uid}-room`;
  const floorId = `${uid}-floor`;
  const memoId = `${uid}-memo`;

  return (
    <form action={formAction} noValidate={false}>
      <div className="split-layout">
        <div className="stack">
          <section className="card">
            <h2>1. 基本情報</h2>
            <div className="form-grid">
              <div className="field">
                <label htmlFor={familyNameId}>姓</label>
                <input id={familyNameId} name="family_name" type="text" required autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor={givenNameId}>名</label>
                <input id={givenNameId} name="given_name" type="text" required autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor={familyFuriganaId}>
                  姓のふりがな <span className="hint">（任意）</span>
                </label>
                <input id={familyFuriganaId} name="family_furigana" type="text" autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor={givenFuriganaId}>
                  名のふりがな <span className="hint">（任意）</span>
                </label>
                <input id={givenFuriganaId} name="given_furigana" type="text" autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor={birthDateId}>生年月日</label>
                <input id={birthDateId} name="birth_date" type="date" min="1900-01-01" max={today} required />
              </div>
              <div className="field">
                <label htmlFor={roomId}>
                  部屋 <span className="hint">（食札は部屋順に並びます）</span>
                </label>
                <IntegerInput id={roomId} name="room" min={ROOM_MIN} max={ROOM_MAX} autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor={floorId}>
                  階 <span className="hint">（任意。{FLOOR_MIN}〜{FLOOR_MAX}）</span>
                </label>
                <IntegerInput id={floorId} name="floor" min={FLOOR_MIN} max={FLOOR_MAX} autoComplete="off" />
              </div>
            </div>
            <TastingField />
          </section>

          <section className="card">
            <h2>2. アレルギー</h2>
            <AllergyFields allergens={allergens} />
          </section>

          <section className="card">
            <h2>3. 最初の基本食箋</h2>
            <DietProfileFields options={options} />
            <SnackAdmissionField />
          </section>
        </div>

        <aside className="sticky-panel">
          <div className="card stack">
            <h2 style={{ fontSize: "1.05rem", marginBottom: 0 }}>入所と登録の確認</h2>

            {state.error ? (
              <p className="error" role="alert" style={{ marginBottom: 0 }}>
                {state.error}
              </p>
            ) : null}

            <div>
              <StayTimeInput
                label="入所日"
                dateName="start_date"
                timeName="start_time"
                date={startDate}
                onDateChange={setStartDate}
                edge="start"
                serveTimes={serveTimes}
              />
              <RequesterField staff={staff} />
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor={memoId}>
                  厨房への伝言 <span className="hint">（任意）</span>
                </label>
                <input id={memoId} name="memo" type="text" />
              </div>
            </div>

            <p className="banner info" style={{ marginBottom: 0, fontSize: "0.85rem" }}>
              登録すると、<strong>承認なしで、すぐ入所として反映</strong>され、食数に入ります。厨房には通知されます。
            </p>

            <button className="button" type="submit" disabled={pending} style={{ width: "100%" }}>
              {pending ? "送信中…" : "登録して、入所を反映する"}
            </button>
          </div>
        </aside>
      </div>
    </form>
  );
}
