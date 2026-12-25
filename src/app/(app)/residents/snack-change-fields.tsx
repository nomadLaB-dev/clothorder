"use client";

import { useId, useState } from "react";
import { ALL_WEEKDAYS, WEEKDAY_LABELS } from "@/lib/diet/skips";
import { describeSnackMask } from "@/lib/snack/resolve";
import type { EntryPeriod } from "@/lib/requests/entry-choice";

/** 曜日（1〜7）のビット（月 = 1 … 日 = 64）。DB の weekday_mask と同じ */
const bit = (d: number) => 1 << (d - 1);

/**
 * おやつの変更の入力欄（依頼入力と、利用者の画面で、共通）。
 *   期間: ずっと（開始日から）／期間限定（開始日〜終了日）
 *   曜日: あり の曜日を、チェックする（1 つも選ばないと、なし）
 * 送る値: period、start_date、end_date（期間限定のときだけ）、snack_weekdays（あり の曜日。複数）。
 * 日付と期間の state は、締切の警告・送信の可否を決める親が持つ。曜日は、ここで持つ（利用者を替えたら、親が key で作り直す）。
 */
export function SnackChangeFields({
  today,
  period,
  onPeriodChange,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  defaultMask,
}: {
  today: string;
  period: EntryPeriod;
  onPeriodChange: (value: EntryPeriod) => void;
  startDate: string;
  onStartDateChange: (value: string) => void;
  endDate: string;
  onEndDateChange: (value: string) => void;
  /** 曜日の初期値（ビット）。なし（0）のときは、毎日 */
  defaultMask: number;
}) {
  const uid = useId();
  const [mask, setMask] = useState(defaultMask > 0 ? defaultMask : 127);

  const limited = period === "limited";
  const endBeforeStart = isSnackEndBeforeStart(period, startDate, endDate);
  const toggle = (d: number) => setMask((m) => m ^ bit(d));

  return (
    <>
      <div className="field">
        <span style={{ fontSize: "0.86rem", fontWeight: 700, color: "var(--text-secondary)" }}>期間</span>
        <div className="checks" role="radiogroup" aria-label="おやつの変更の期間" style={{ marginBottom: 0 }}>
          <label className="check-pill">
            <input
              type="radio"
              name="period"
              value="permanent"
              checked={!limited}
              onChange={() => onPeriodChange("permanent")}
            />
            <span>ずっと（基本のおやつを変える）</span>
          </label>
          <label className="check-pill">
            <input
              type="radio"
              name="period"
              value="limited"
              checked={limited}
              onChange={() => onPeriodChange("limited")}
            />
            <span>期間限定（期間中だけ。終わると基本のおやつに戻る）</span>
          </label>
        </div>
      </div>

      <div className="form-grid">
        <div className="field">
          <label htmlFor={`${uid}-start_date`}>{limited ? "開始日" : "この日から"}</label>
          <input
            id={`${uid}-start_date`}
            name="start_date"
            type="date"
            value={startDate}
            min={today}
            onChange={(e) => onStartDateChange(e.target.value)}
            required
          />
        </div>
        {limited ? (
          <div className="field">
            <label htmlFor={`${uid}-end_date`}>終了日</label>
            <input
              id={`${uid}-end_date`}
              name="end_date"
              type="date"
              value={endDate}
              min={startDate || today}
              onChange={(e) => onEndDateChange(e.target.value)}
              required
            />
          </div>
        ) : null}
      </div>
      {endBeforeStart ? (
        <p className="error" role="alert">
          終了日は、開始日と同じか、それより後の日にしてください。
        </p>
      ) : null}

      <fieldset className="group">
        <legend>おやつを出す曜日</legend>
        <p className="muted" style={{ marginTop: 0 }}>
          おやつを出す曜日にチェックします。外した曜日は、おやつなしです。
          {limited ? "期間限定のあいだは、基本のおやつの曜日を引き継がず、ここで選んだ曜日だけが使われます。" : null}
        </p>
        <div className="weekday-chips" role="group" aria-label="おやつを出す曜日">
          {ALL_WEEKDAYS.map((d) => (
            <label className="check-pill" key={d}>
              <input
                type="checkbox"
                name="snack_weekdays"
                value={d}
                checked={(mask & bit(d)) !== 0}
                onChange={() => toggle(d)}
              />
              <span>{WEEKDAY_LABELS[d - 1]}</span>
            </label>
          ))}
        </div>
        <div className="weekday-row-actions" style={{ marginTop: "0.5rem", alignItems: "center" }}>
          <button type="button" className="button secondary small" onClick={() => setMask(127)}>
            毎日あり
          </button>
          <button type="button" className="button secondary small" onClick={() => setMask(0)}>
            すべてなし
          </button>
          <span className="muted weekday-row-summary">{describeSnackMask(mask)}</span>
        </div>
      </fieldset>
    </>
  );
}

/** 期間限定で、終了日が開始日より前か（送信を止める判定。親が使う） */
export function isSnackEndBeforeStart(period: EntryPeriod, startDate: string, endDate: string): boolean {
  return period === "limited" && endDate !== "" && startDate !== "" && endDate < startDate;
}
