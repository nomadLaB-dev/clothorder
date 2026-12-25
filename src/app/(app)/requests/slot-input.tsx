"use client";

import { useId } from "react";
import { MEAL_LABELS, MEAL_SLOTS, type MealSlot } from "@/lib/diet/labels";

/** 日付 + 食事（朝・昼・夕）の入力 */
export function SlotInput({
  label,
  dateName,
  mealName,
  date,
  onDateChange,
  defaultMeal = "asa",
  disabled = false,
  hint,
  min,
}: {
  label: string;
  dateName: string;
  mealName: string;
  date: string;
  onDateChange: (value: string) => void;
  defaultMeal?: MealSlot;
  disabled?: boolean;
  hint?: string;
  /** 選べる最初の日（YYYY-MM-DD） */
  min?: string;
}) {
  const uid = useId();
  const dateId = `${uid}-${dateName}`;
  const mealId = `${uid}-${mealName}`;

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
          disabled={disabled}
          required={!disabled}
        />
        {hint ? <span className="hint">{hint}</span> : null}
      </div>
      <div className="field">
        <label htmlFor={mealId}>食事</label>
        <select id={mealId} name={mealName} defaultValue={defaultMeal} disabled={disabled}>
          {MEAL_SLOTS.map((m) => (
            <option key={m} value={m}>
              {MEAL_LABELS[m]}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
