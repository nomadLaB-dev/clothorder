"use client";

import { useActionState, useId, useState } from "react";
import type { DeadlineSettings } from "@/lib/dates/deadline";
import type { ServeTimes } from "@/lib/meals/serve-times";
import { submitRequestAction, type RequestFormState } from "../../requests/actions";
import { DeadlineNotice } from "../../requests/deadline-notice";
import { StayTimeInput } from "../../requests/stay-time-input";
import { AllergyFields, type AllergenOption } from "../allergy-fields";
import { DietProfileFields, type DietFieldDefaults, type DietFieldOptions } from "../diet-profile-fields";
import { SnackAdmissionField } from "../snack-admission-field";
import type { AllergyStatus } from "@/lib/diet/describe";

const initial: RequestFormState = { error: null };

function Result({ state }: { state: RequestFormState }) {
  return (
    <>
      {state.error ? (
        <p className="error" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.message ? (
        <p className="banner ok" role="status">
          {state.message}
        </p>
      ) : null}
    </>
  );
}

function MemoField() {
  const memoId = useId();
  return (
    <div className="field">
      <label htmlFor={memoId}>
        厨房への伝言 <span className="hint">（任意）</span>
      </label>
      <input id={memoId} name="memo" type="text" />
    </div>
  );
}

/**
 * アレルギーの変更。承認は要らず、保存すると、すぐ反映される。変更の履歴（いつ・誰が・前→後）が残り、厨房に通知される。
 */
export function AllergyChangeForm({
  residentId,
  allergens,
  defaults,
}: {
  residentId: string;
  allergens: AllergenOption[];
  defaults: { status?: AllergyStatus; allergenIds?: string[]; note?: string };
}) {
  const [state, formAction, pending] = useActionState(submitRequestAction, initial);

  return (
    <form action={formAction}>
      <input type="hidden" name="kind" value="allergy_change" />
      <input type="hidden" name="resident_id" value={residentId} />
      <Result state={state} />
      <AllergyFields allergens={allergens} defaults={defaults} />
      <MemoField />
      <button className="button mobile-full-btn" type="submit" disabled={pending}>
        {pending ? "送信中…" : "アレルギーの変更を反映する"}
      </button>
    </form>
  );
}

/**
 * 再入所の手続き。退所した利用者が再び入所するときに使う。
 * 承認は要らず、保存するとすぐ反映されて食数に入り、厨房に通知される。
 */
export function ReadmissionForm({
  residentId,
  options,
  allergens,
  dietDefaults,
  allergyDefaults,
  snackDefault = false,
  today,
  now,
  deadline,
  serveTimes,
}: {
  residentId: string;
  options: DietFieldOptions;
  allergens: AllergenOption[];
  dietDefaults?: DietFieldDefaults;
  /** 再入所のときの、おやつの初期値（前回の設定） */
  snackDefault?: boolean;
  allergyDefaults?: { status?: AllergyStatus; allergenIds?: string[]; note?: string };
  serveTimes: ServeTimes;
  today: string;
  /** サーバーが画面を作った時刻（ISO 8601）。締切の警告の基準 */
  now: string;
  /** 施設の、締切の設定 */
  deadline: DeadlineSettings;
}) {
  const [state, formAction, pending] = useActionState(submitRequestAction, initial);
  const [startDate, setStartDate] = useState(today);

  return (
    <form action={formAction}>
      <input type="hidden" name="kind" value="admission" />
      <input type="hidden" name="resident_id" value={residentId} />
      <input type="hidden" name="redirect" value={`/residents/${residentId}?sent=1`} />
      <Result state={state} />

      <p className="banner info" style={{ marginBottom: "1rem", fontSize: "0.88rem" }}>
        再入所は<strong>承認なしで即時反映</strong>され、指定した食事から食数に入ります。厨房には通知されます。
      </p>

      <StayTimeInput
        label="再入所の日"
        dateName="start_date"
        timeName="start_time"
        date={startDate}
        onDateChange={setStartDate}
        edge="start"
        serveTimes={serveTimes}
      />
      <AllergyFields allergens={allergens} defaults={allergyDefaults} />
      <h3 style={{ margin: "0.75rem 0 0.5rem" }}>基本食箋</h3>
      <DietProfileFields options={options} defaults={dietDefaults} />
      <SnackAdmissionField defaultChecked={snackDefault} />
      <DeadlineNotice targetDate={startDate} settings={deadline} now={now} />
      <MemoField />

      <button className="button mobile-full-btn" type="submit" disabled={pending}>
        {pending ? "送信中…" : "再入所を反映する"}
      </button>
    </form>
  );
}
