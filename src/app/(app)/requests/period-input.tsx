"use client";

import { SlotInput } from "./slot-input";

/**
 * 「開始｜終了」の期間の入力（日付 + 食事）。食箋の期間限定と、欠食で共通。
 * allowIndefinite のとき、「終了未定」にできる（終了の入力を無効にして、依頼には終了を載せない）。
 */
export function PeriodInput({
  min,
  startLabel,
  endLabel,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  allowIndefinite = false,
  indefinite = false,
  onIndefiniteChange,
}: {
  /** 選べる最初の日（YYYY-MM-DD） */
  min: string;
  startLabel: string;
  endLabel: string;
  startDate: string;
  onStartDateChange: (value: string) => void;
  endDate: string;
  onEndDateChange: (value: string) => void;
  allowIndefinite?: boolean;
  indefinite?: boolean;
  onIndefiniteChange?: (value: boolean) => void;
}) {
  return (
    <div className="two-col-grid">
      <fieldset className="group">
        <legend>開始</legend>
        <SlotInput
          min={min}
          label={startLabel}
          dateName="start_date"
          mealName="start_meal"
          date={startDate}
          onDateChange={onStartDateChange}
        />
      </fieldset>
      <fieldset className="group">
        <legend>終了</legend>
        <SlotInput
          min={min}
          label={endLabel}
          dateName="end_date"
          mealName="end_meal"
          date={endDate}
          onDateChange={onEndDateChange}
          defaultMeal="yoru"
          disabled={allowIndefinite && indefinite}
        />
        {allowIndefinite ? (
          <div className="checks" style={{ marginBottom: 0 }}>
            <label className="check-pill">
              <input
                type="checkbox"
                name="indefinite"
                checked={indefinite}
                onChange={(e) => onIndefiniteChange?.(e.target.checked)}
              />
              <span>終了未定（当面の間、続く）</span>
            </label>
          </div>
        ) : null}
      </fieldset>
    </div>
  );
}
