"use client";

import { useActionState, useId, useState } from "react";
import { namesMatch } from "@/lib/residents/confirm";
import type { ServeTimes } from "@/lib/meals/serve-times";
import { StayTimeInput } from "../../requests/stay-time-input";
import { RequesterField, type StaffOption } from "../../requester-field";
import { dischargeResidentAction, type FormState } from "../actions";
import { useTerms } from "../../terms-context";

const initial: FormState = { error: null };

/**
 * 退所・死去の手続き。取り返しがつかないので、警告を出し、利用者の名前を入力させる（GitHub の削除と同じ形）。
 * 厨房の承認は要らず、実行すると、すぐ、指定した食事で止まる（厨房に通知される）。
 */
export function DischargeForm({
  residentId,
  residentName,
  staff,
  today,
  serveTimes,
}: {
  residentId: string;
  residentName: string;
  staff: StaffOption[];
  today: string;
  serveTimes: ServeTimes;
}) {
  const uid = useId();
  const terms = useTerms();
  const [state, formAction, pending] = useActionState(dischargeResidentAction, initial);
  const [endDate, setEndDate] = useState(today);
  const [typed, setTyped] = useState("");
  const confirmed = namesMatch(typed, residentName);

  const memoId = `${uid}-memo`;
  const confirmId = `${uid}-confirm_name`;
  const confirmHintId = `${uid}-confirm_hint`;

  return (
    <form action={formAction} className="danger-zone">
      <input type="hidden" name="id" value={residentId} />
      {state.error ? (
        <p className="error" role="alert">
          {state.error}
        </p>
      ) : null}

      <p className="banner error" role="alert" style={{ marginBottom: 0 }}>
        <strong>この処理は、元に戻せません。</strong>
        実行すると、厨房の承認なしで、すぐに、指定した食事で止まります。未来の食事は、食数から外れます。
        間違えて実行したときは、再入所の手続きが必要です。
      </p>

      <StayTimeInput
        label="退所する日"
        dateName="end_date"
        timeName="end_time"
        date={endDate}
        onDateChange={setEndDate}
        edge="end"
        serveTimes={serveTimes}
        hint={`退所の時刻より前に提供する食事まで、提供します。これより後ろの、承認待ちの${terms.request}は、自動で取り下げられます。`}
      />

      <div className="form-grid">
        <div className="field">
          <label htmlFor={memoId}>
            厨房への伝言 <span className="hint">（任意。例: 施設を移る・死去）</span>
          </label>
          <input id={memoId} name="memo" type="text" autoComplete="off" />
        </div>
        <RequesterField staff={staff} />
      </div>

      <div className="field">
        <label htmlFor={confirmId}>
          確認のため、利用者の名前「<strong>{residentName}</strong>」を入力してください
        </label>
        <input
          id={confirmId}
          name="confirm_name"
          type="text"
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          aria-describedby={confirmHintId}
        />
        <span id={confirmHintId} className="hint">
          名前が合うまで、実行ボタンは押せません。{typed && !confirmed ? "（まだ、名前が合っていません）" : ""}
        </span>
      </div>

      <button className="button danger" type="submit" disabled={!confirmed || pending}>
        {pending ? "実行しています…" : "退所を実行する（元に戻せません）"}
      </button>
    </form>
  );
}
