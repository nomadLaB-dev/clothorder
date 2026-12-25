"use client";

import { useId, useState } from "react";
import { MEAL_LABELS } from "@/lib/diet/labels";
import {
  describeResolvedSlot,
  parseTimeOfDay,
  resolveStaySlot,
  type ServeTimes,
} from "@/lib/meals/serve-times";

/**
 * 入所・退所の「日付 + 時刻」の入力。
 * 最初/最後の食事は、手で選ばせない。時刻と、施設の提供時刻から決まる（DB も、同じ規則で決める）。
 * 時刻は、空のまま始める（初期値を入れると、入れ忘れたまま、別の食事で確定してしまう）。
 */
export function StayTimeInput({
  label,
  dateName,
  timeName,
  date,
  onDateChange,
  edge,
  serveTimes,
  hint,
  min,
}: {
  label: string;
  dateName: string;
  timeName: string;
  date: string;
  onDateChange: (value: string) => void;
  /** start = 入所（最初の食事）／ end = 退所（最後の食事） */
  edge: "start" | "end";
  serveTimes: ServeTimes;
  hint?: string;
  /** 選べる最初の日（YYYY-MM-DD） */
  min?: string;
}) {
  const uid = useId();
  const dateId = `${uid}-${dateName}`;
  const timeId = `${uid}-${timeName}`;
  const previewId = `${uid}-preview`;
  const [time, setTime] = useState("");

  const parsed = parseTimeOfDay(time);
  let preview: string | null = null;
  if (parsed && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    try {
      preview = describeResolvedSlot(resolveStaySlot(serveTimes, date, parsed, edge), edge);
    } catch {
      preview = null; // 存在しない日付。送信時に、サーバーが知らせる
    }
  }

  return (
    <div className="form-grid">
      <div className="field">
        <label htmlFor={dateId}>{label}</label>
        <input
          id={dateId}
          name={dateName}
          type="date"
          value={date}
          min={min}
          onChange={(e) => onDateChange(e.target.value)}
          required
        />
        {hint ? <span className="hint">{hint}</span> : null}
      </div>
      <div className="field">
        <label htmlFor={timeId}>時刻</label>
        <input
          id={timeId}
          name={timeName}
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          aria-describedby={previewId}
          required
        />
        <span id={previewId} className="hint" aria-live="polite">
          {preview
            ? `→ ${preview}。提供時刻: 朝 ${serveTimes.asa}・昼 ${serveTimes.hiru}・夕 ${serveTimes.yoru}`
            : `時刻から、${edge === "start" ? "最初" : "最後"}の食事が決まります（${MEAL_LABELS.asa} ${serveTimes.asa}・${MEAL_LABELS.hiru} ${serveTimes.hiru}・${MEAL_LABELS.yoru} ${serveTimes.yoru}）`}
        </span>
      </div>
    </div>
  );
}
