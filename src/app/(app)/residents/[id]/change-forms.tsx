"use client";

import { useActionState, useId, useState } from "react";
import type { DeadlineSettings } from "@/lib/dates/deadline";
import { toJstDateString } from "@/lib/dates/jst";
import { MEAL_LABELS, MEAL_SLOTS } from "@/lib/diet/labels";
import type { ServeTimes } from "@/lib/meals/serve-times";
import { submitRequestAction, type RequestFormState } from "../../requests/actions";
import { useTerms } from "../../terms-context";
import { DeadlineNotice } from "../../requests/deadline-notice";
import { StayTimeInput } from "../../requests/stay-time-input";
import { RequesterField, type StaffOption } from "../../requester-field";
import { AllergyFields, type AllergenOption } from "../allergy-fields";
import { DietProfileFields, type DietFieldDefaults, type DietFieldOptions } from "../diet-profile-fields";
import { SnackAdmissionField } from "../snack-admission-field";
import { SnackChangeFields, isSnackEndBeforeStart } from "../snack-change-fields";
import type { EntryPeriod } from "@/lib/requests/entry-choice";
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

function MemoFields({ staff }: { staff: StaffOption[] }) {
  const memoId = useId();
  return (
    <div className="form-grid">
      <div className="field">
        <label htmlFor={memoId}>
          厨房への伝言 <span className="hint">（任意）</span>
        </label>
        <input id={memoId} name="memo" type="text" />
      </div>
      <RequesterField staff={staff} />
    </div>
  );
}

/**
 * 基本食箋の変更。保存すると、その人のデータが直接変わるのではなく、厨房への「変更依頼」になる。
 * 厨房が承認すると、指定した食事から、新しい基本食箋が使われる。
 */
export function DietChangeForm({
  residentId,
  options,
  defaults,
  today,
  now,
  staff,
  deadline,
}: {
  residentId: string;
  options: DietFieldOptions;
  defaults: DietFieldDefaults;
  today: string;
  /** サーバーが画面を作った時刻（ISO 8601）。締切の警告の基準 */
  now: string;
  staff: StaffOption[];
  /** 施設の、締切の設定 */
  deadline: DeadlineSettings;
}) {
  const uid = useId();
  const [state, formAction, pending] = useActionState(submitRequestAction, initial);
  const terms = useTerms();
  const [startDate, setStartDate] = useState(today);

  // 対象日が今日より前のときは送れない（サーバーも、同じ規則で拒否する）
  const isPast = startDate !== "" && startDate < toJstDateString(new Date(now));
  const startDateId = `${uid}-start_date`;
  const startMealId = `${uid}-start_meal`;

  return (
    <form action={formAction}>
      <input type="hidden" name="kind" value="diet_change" />
      <input type="hidden" name="resident_id" value={residentId} />
      <Result state={state} />

      <div className="form-grid">
        <div className="field">
          <label htmlFor={startDateId}>この食箋を使い始める日</label>
          <input
            id={startDateId}
            name="start_date"
            type="date"
            value={startDate}
            min={today}
            onChange={(e) => setStartDate(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor={startMealId}>最初の食事</label>
          <select id={startMealId} name="start_meal" defaultValue="asa">
            {MEAL_SLOTS.map((m) => (
              <option key={m} value={m}>
                {MEAL_LABELS[m]}食から
              </option>
            ))}
          </select>
        </div>
      </div>

      <DietProfileFields options={options} defaults={defaults} />
      <DeadlineNotice targetDate={startDate} settings={deadline} now={now} rejectPast />
      <MemoFields staff={staff} />

      <button className="button" type="submit" disabled={pending || isPast}>
        {pending ? "送信中…" : `厨房に${terms.request}を送る`}
      </button>
    </form>
  );
}

/**
 * アレルギーの変更。承認は要らず、保存すると、すぐ反映される。変更の履歴（いつ・誰が・前→後）が残り、厨房に通知される。
 */
export function AllergyChangeForm({
  residentId,
  allergens,
  defaults,
  staff,
}: {
  residentId: string;
  allergens: AllergenOption[];
  defaults: { status?: AllergyStatus; allergenIds?: string[]; note?: string };
  staff: StaffOption[];
}) {
  const [state, formAction, pending] = useActionState(submitRequestAction, initial);

  return (
    <form action={formAction}>
      <input type="hidden" name="kind" value="allergy_change" />
      <input type="hidden" name="resident_id" value={residentId} />
      <Result state={state} />
      <AllergyFields allergens={allergens} defaults={defaults} />
      <MemoFields staff={staff} />
      <button className="button" type="submit" disabled={pending}>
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
  staff,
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
  staff: StaffOption[];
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
      <MemoFields staff={staff} />

      <button className="button" type="submit" disabled={pending}>
        {pending ? "送信中…" : "再入所を反映する"}
      </button>
    </form>
  );
}

/**
 * おやつの変更。基本食箋とは別の、専用の入口。厨房への「変更依頼」になり、承認されると反映される。
 *   ずっと: 開始日から、基本のおやつが変わる。期間限定: その期間だけ。どちらも、おやつを出す曜日を選ぶ。
 */
export function SnackChangeForm({
  residentId,
  currentMask,
  today,
  now,
  staff,
  deadline,
}: {
  residentId: string;
  /** いまの、基本のおやつの曜日（ビット。月 = 1 … 日 = 64。0 = なし）。曜日の初期値 */
  currentMask: number;
  today: string;
  /** サーバーが画面を作った時刻（ISO 8601）。締切の警告の基準 */
  now: string;
  staff: StaffOption[];
  /** 施設の、締切の設定 */
  deadline: DeadlineSettings;
}) {
  const [state, formAction, pending] = useActionState(submitRequestAction, initial);
  const terms = useTerms();
  const [period, setPeriod] = useState<EntryPeriod>("permanent");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  const isPast = startDate !== "" && startDate < toJstDateString(new Date(now));
  const endBeforeStart = isSnackEndBeforeStart(period, startDate, endDate);

  return (
    <form action={formAction}>
      <input type="hidden" name="kind" value="snack_change" />
      <input type="hidden" name="resident_id" value={residentId} />
      <Result state={state} />

      <SnackChangeFields
        today={today}
        period={period}
        onPeriodChange={setPeriod}
        startDate={startDate}
        onStartDateChange={setStartDate}
        endDate={endDate}
        onEndDateChange={setEndDate}
        defaultMask={currentMask}
      />
      <DeadlineNotice targetDate={startDate} settings={deadline} now={now} rejectPast />
      <MemoFields staff={staff} />

      <button className="button" type="submit" disabled={pending || isPast || endBeforeStart}>
        {pending ? "送信中…" : `厨房に${terms.request}を送る`}
      </button>
    </form>
  );
}
