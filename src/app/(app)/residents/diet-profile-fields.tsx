"use client";

import { useId } from "react";
import type { MealSlot } from "@/lib/diet/labels";
import type { SkippedDays } from "@/lib/diet/skips";
import { MealPlanFields } from "./meal-plan-fields";

export interface Option {
  id: string;
  label: string;
}
export interface CookingOption extends Option {
  isRice: boolean;
}

/** 選択肢（有効なマスタだけ） */
export interface DietFieldOptions {
  cooking: CookingOption[];
  portion: Option[];
  side: Option[];
  soup: Option[];
  utensil: Option[];
  restriction: Option[];
  /** 量の初期値（「普通」） */
  defaultPortionId: string | null;
}

export interface MealOverrideDefaults {
  cooking?: string;
  portion?: string;
  side?: string;
  soup?: string;
}

export interface DietFieldDefaults {
  cooking?: string;
  portion?: string;
  side?: string;
  soup?: string;
  cardNote?: string;
  utensils?: string[];
  restrictions?: string[];
  meals?: Partial<Record<MealSlot, MealOverrideDefaults>>;
  /** 提供しない食事（食事ごとの、曜日 1〜7）。毎日は、7 つすべて */
  skips?: Partial<Record<MealSlot, number[]>>;
}

/**
 * 基本食箋の入力欄。
 *   1. 提供する曜日（食事ごと）→ 2. 食事の内容（朝・昼・夕。同じ内容なら、1 食分）→ 食具・制限・食札の特記事項
 * 曜日と食事の内容は、MealPlanFields が受け持つ。ここで送る項目名は、parseDietProfileForm（src/lib/diet/form.ts）と対応している。
 * 主食は「炊き方」と「量」の 2 つ。米を使わない炊き方（洋食セット等）を選ぶと、量は選べなくなる。
 */
export function DietProfileFields({
  options,
  defaults = {},
  compareSkips,
}: {
  options: DietFieldOptions;
  defaults?: DietFieldDefaults;
  /** 渡すと、提供しない曜日がこれと違う食事に、注意を出す（期間限定の食箋で、基本食箋の曜日を渡す） */
  compareSkips?: SkippedDays;
}) {
  const uid = useId();
  const cardNoteId = `${uid}-card_note`;

  return (
    <>
      <MealPlanFields options={options} defaults={defaults} compareSkips={compareSkips} />

      <div className="two-col-grid">
        <fieldset className="group">
          <legend>食具</legend>
          {options.utensil.length > 0 ? (
            <div className="check-grid">
              {options.utensil.map((u) => (
                <label className="check-pill" key={u.id}>
                  <input
                    type="checkbox"
                    name="utensil_ids"
                    value={u.id}
                    defaultChecked={defaults.utensils?.includes(u.id)}
                  />
                  <span>{u.label}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="muted" style={{ marginTop: 0 }}>
              食具のマスタがありません。
            </p>
          )}
        </fieldset>

        <fieldset className="group">
          <legend>制限</legend>
          {options.restriction.length > 0 ? (
            <div className="check-grid">
              {options.restriction.map((r) => (
                <label className="check-pill" key={r.id}>
                  <input
                    type="checkbox"
                    name="restriction_ids"
                    value={r.id}
                    defaultChecked={defaults.restrictions?.includes(r.id)}
                  />
                  <span>{r.label}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="muted" style={{ marginTop: 0 }}>
              制限のマスタがありません。
            </p>
          )}
        </fieldset>
      </div>

      <div className="field">
        <label htmlFor={cardNoteId}>
          食札の特記事項{" "}
          <span className="hint">（食札に赤字で載ります。例: 全カレー「ルー」別皿、朝：パン食）</span>
        </label>
        <input id={cardNoteId} name="card_note" type="text" defaultValue={defaults.cardNote ?? ""} />
      </div>
    </>
  );
}
