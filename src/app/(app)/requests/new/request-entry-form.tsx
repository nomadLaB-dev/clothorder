"use client";

import { useActionState, useId, useMemo, useState } from "react";
import type { DeadlineSettings } from "@/lib/dates/deadline";
import {
  ENTRY_CATEGORIES,
  ENTRY_CATEGORY_LABELS,
  entryKind,
  type CancellationAction,
  type EntryCategory,
  type EntryPeriod,
} from "@/lib/requests/entry-choice";
import { requiresApproval } from "@/lib/requests/kinds";
import { submitRequestAction, type RequestFormState } from "../actions";
import {
  DietProfileFields,
  type DietFieldDefaults,
  type DietFieldOptions,
} from "../../residents/diet-profile-fields";
import { RequesterField, type StaffOption } from "../../requester-field";
import { toJstDateString } from "@/lib/dates/jst";
import { DeadlineNotice } from "../deadline-notice";
import { PeriodInput } from "../period-input";
import { SlotInput } from "../slot-input";
import { useTerms } from "../../terms-context";
import { SnackChangeFields, isSnackEndBeforeStart } from "../../residents/snack-change-fields";

const initial: RequestFormState = { error: null };

export interface ResidentChoice {
  id: string;
  label: string;
}
export interface CancellationChoice {
  id: string;
  residentId: string;
  label: string;
}

const CATEGORY_HELP: Record<EntryCategory, string> = {
  diet: "食箋（曜日・朝昼夕の内容・食具・制限・食札の特記事項）を変えます。ずっと変える（基本食箋の変更）か、期間中だけ変えるか（期間限定。終わると基本食箋に戻る）を選びます。",
  snack: "おやつを出す曜日（あり/なし）を変えます。ずっと変える（基本のおやつの変更）か、期間中だけ変えるか（期間限定。終わると基本のおやつに戻る）を選びます。",
  cancellation: "食事を提供しない期間です。終わりが決まっていないときは「終了未定」にします。終了未定の欠食を終わらせる（再開）こともここからです。",
};

export function RequestEntryForm({
  residents,
  residentDietDefaults,
  residentSnackMasks,
  cancellations,
  options,
  staff,
  today,
  now,
  deadline,
}: {
  residents: ResidentChoice[];
  residentDietDefaults: Record<string, DietFieldDefaults>;
  /** 利用者ごとの、いまの基本のおやつの曜日（ビット。月 = 1 … 日 = 64）。おやつの変更の、曜日の初期値 */
  residentSnackMasks: Record<string, number>;
  cancellations: CancellationChoice[];
  options: DietFieldOptions;
  staff: StaffOption[];
  today: string;
  /** サーバーが画面を作った時刻（ISO 8601）。締切の警告の基準 */
  now: string;
  /** 施設の、締切の設定 */
  deadline: DeadlineSettings;
}) {
  const uid = useId();
  const terms = useTerms();
  const [state, formAction, pending] = useActionState(submitRequestAction, initial);
  const [category, setCategory] = useState<EntryCategory>("diet");
  // 食箋・おやつの変更: ずっと（基本の変更）／期間限定
  const [period, setPeriod] = useState<EntryPeriod>("permanent");
  // 欠食: 始める／終了未定の欠食を終わらせる（再開）
  const [cancellationAction, setCancellationAction] = useState<CancellationAction>("start");
  // 画面の選択から、サーバーへ送る種類を決める（DB の依頼の種類は、これまでと同じ）
  const kind = entryKind(category, period, cancellationAction);
  const [residentId, setResidentId] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [indefinite, setIndefinite] = useState(false);

  const residentCancellations = useMemo(
    () => cancellations.filter((c) => c.residentId === residentId),
    [cancellations, residentId],
  );

  const selectedDefaults = residentId ? residentDietDefaults[residentId] : undefined;

  // 締切は、変更が効き始める日が基準（再開は、欠食の最後の食事の日）
  const targetDate = kind === "resume" ? endDate : startDate;
  const needsApproval = requiresApproval(kind);
  // 対象日が今日より前のときは送れない（サーバーも、同じ規則で拒否する）
  const isPast = targetDate !== "" && targetDate < toJstDateString(new Date(now));
  const snackEndBeforeStart = kind === "snack_change" && isSnackEndBeforeStart(period, startDate, endDate);

  const residentSelectId = `${uid}-resident_id`;
  const exceptionSelectId = `${uid}-exception_id`;
  const memoId = `${uid}-memo`;

  return (
    <form action={formAction}>
      <input type="hidden" name="redirect" value="/requests" />
      <input type="hidden" name="kind" value={kind} />

      <div className="split-layout">
        <div className="stack">
          <section className="card">
            <h2>1. 対象の利用者と{terms.request}の種類</h2>

            <div className="field" style={{ marginBottom: "0.75rem" }}>
              <label htmlFor={residentSelectId}>対象の利用者</label>
              <select
                id={residentSelectId}
                name="resident_id"
                required
                value={residentId}
                onChange={(e) => setResidentId(e.target.value)}
              >
                <option value="">選んでください</option>
                {residents.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field" style={{ marginBottom: "0.5rem" }}>
              <span style={{ fontSize: "0.86rem", fontWeight: 700, color: "var(--text-secondary)" }}>
                {terms.request}の種類
              </span>
              <div className="kind-grid" role="radiogroup" aria-label={`${terms.request}の種類`}>
                {ENTRY_CATEGORIES.map((c) => {
                  const selected = category === c;
                  return (
                    <label className="kind-card" key={c} data-selected={selected ? "true" : undefined}>
                      <div className="kind-card-title" style={{ justifyContent: "space-between" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
                          <input
                            type="radio"
                            name="category"
                            value={c}
                            checked={selected}
                            onChange={() => setCategory(c)}
                          />
                          <span>{ENTRY_CATEGORY_LABELS[c]}</span>
                        </span>
                        <span className="badge warn">要承認</span>
                      </div>
                      <span className="kind-card-desc">{CATEGORY_HELP[c]}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
              ※ 新規入所・再入所・退所・アレルギーの変更は、「利用者」の画面から行います（承認なしで即時反映され、厨房に通知されます）。
            </p>
          </section>

          <section className="card">
            <h2>2. {ENTRY_CATEGORY_LABELS[category]}の内容</h2>

            {category === "diet" ? (
              <>
                <div className="field">
                  <span style={{ fontSize: "0.86rem", fontWeight: 700, color: "var(--text-secondary)" }}>期間</span>
                  <div className="checks" role="radiogroup" aria-label="食箋の変更の期間" style={{ marginBottom: 0 }}>
                    <label className="check-pill">
                      <input
                        type="radio"
                        name="period"
                        value="permanent"
                        checked={period === "permanent"}
                        onChange={() => setPeriod("permanent")}
                      />
                      <span>ずっと（基本食箋を変える）</span>
                    </label>
                    <label className="check-pill">
                      <input
                        type="radio"
                        name="period"
                        value="limited"
                        checked={period === "limited"}
                        onChange={() => setPeriod("limited")}
                      />
                      <span>期間限定（期間中だけ、この食箋。終わると基本食箋に戻る）</span>
                    </label>
                  </div>
                </div>

                {period === "permanent" ? (
                  <SlotInput
                    min={today}
                    label="この食箋を使い始める日"
                    dateName="start_date"
                    mealName="start_meal"
                    date={startDate}
                    onDateChange={setStartDate}
                  />
                ) : (
                  <PeriodInput
                    min={today}
                    startLabel="開始日"
                    endLabel="終了日"
                    startDate={startDate}
                    onStartDateChange={setStartDate}
                    endDate={endDate}
                    onEndDateChange={setEndDate}
                  />
                )}

                {/* 食箋の入力欄は、ずっと／期間限定で同じ（切り替えても、入力が消えないよう、1 箇所に置く） */}
                {!residentId ? (
                  <p className="banner info" style={{ marginBottom: "0.85rem", fontSize: "0.85rem" }}>
                    対象の利用者を選ぶと、現在の基本食箋が初期表示されます。
                  </p>
                ) : null}
                <DietProfileFields
                  key={residentId || "empty"}
                  options={options}
                  defaults={selectedDefaults}
                  // 期間限定の食箋は、期間中、基本食箋の提供しない曜日を引き継がない。違うときは、注意を出す
                  compareSkips={period === "limited" && selectedDefaults ? (selectedDefaults.skips ?? {}) : undefined}
                />
              </>
            ) : null}

            {category === "snack" ? (
              <SnackChangeFields
                // 利用者を替えたら、その人の、いまの曜日から、入力し直す
                key={residentId || "empty"}
                today={today}
                period={period}
                onPeriodChange={setPeriod}
                startDate={startDate}
                onStartDateChange={setStartDate}
                endDate={endDate}
                onEndDateChange={setEndDate}
                defaultMask={residentId ? (residentSnackMasks[residentId] ?? 0) : 0}
              />
            ) : null}

            {category === "cancellation" ? (
              <>
                <div className="field">
                  <span style={{ fontSize: "0.86rem", fontWeight: 700, color: "var(--text-secondary)" }}>操作</span>
                  <div className="checks" role="radiogroup" aria-label="欠食の操作" style={{ marginBottom: 0 }}>
                    <label className="check-pill">
                      <input
                        type="radio"
                        name="cancellation_action"
                        value="start"
                        checked={cancellationAction === "start"}
                        onChange={() => setCancellationAction("start")}
                      />
                      <span>欠食を始める</span>
                    </label>
                    <label className="check-pill">
                      <input
                        type="radio"
                        name="cancellation_action"
                        value="end"
                        checked={cancellationAction === "end"}
                        onChange={() => setCancellationAction("end")}
                      />
                      <span>終了未定の欠食を終わらせる（再開）</span>
                    </label>
                  </div>
                </div>

                {cancellationAction === "start" ? (
                  <PeriodInput
                    min={today}
                    startLabel="欠食の開始"
                    endLabel="欠食の終了（最後の食事）"
                    startDate={startDate}
                    onStartDateChange={setStartDate}
                    endDate={endDate}
                    onEndDateChange={setEndDate}
                    allowIndefinite
                    indefinite={indefinite}
                    onIndefiniteChange={setIndefinite}
                  />
                ) : (
                  <>
                    <div className="field">
                      <label htmlFor={exceptionSelectId}>終わらせる欠食</label>
                      <select id={exceptionSelectId} name="exception_id" required defaultValue="">
                        <option value="">
                          {residentId
                            ? residentCancellations.length > 0
                              ? "選んでください"
                              : "終了未定の欠食は、ありません"
                            : "先に、利用者を選んでください"}
                        </option>
                        {residentCancellations.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <SlotInput
                      min={today}
                      label="欠食の最後の食事（次の食事から、再開）"
                      dateName="end_date"
                      mealName="end_meal"
                      date={endDate}
                      onDateChange={setEndDate}
                      defaultMeal="yoru"
                    />
                  </>
                )}
              </>
            ) : null}
          </section>
        </div>

        <aside className="sticky-panel">
          <div className="card stack-sm">
            <h2 style={{ marginBottom: 0 }}>確認・送信</h2>

            {state.error ? (
              <p className="error" role="alert" style={{ marginBottom: 0 }}>
                {state.error}
              </p>
            ) : null}

            <DeadlineNotice targetDate={targetDate} settings={deadline} now={now} rejectPast />

            <div className={needsApproval ? "banner info" : "banner ok"} style={{ fontSize: "0.85rem" }}>
              <strong>厨房の承認が必要です</strong>
              <div>送信すると「承認待ち」になり、厨房が承認したタイミングで食数に反映されます。</div>
            </div>

            <div>
              <RequesterField staff={staff} />

              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor={memoId}>
                  厨房への伝言 <span className="hint">（任意）</span>
                </label>
                <input id={memoId} name="memo" type="text" placeholder="例: 入院のため" />
              </div>
            </div>

            <button className="button" type="submit" disabled={pending || isPast || snackEndBeforeStart} style={{ width: "100%" }}>
              {pending ? "送信中…" : `厨房に${terms.request}を送る`}
            </button>
          </div>
        </aside>
      </div>
    </form>
  );
}
