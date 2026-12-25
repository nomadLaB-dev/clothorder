"use client";

import { useId, useState } from "react";
import { MEAL_LABELS, MEAL_SLOTS, type MealSlot } from "@/lib/diet/labels";
import {
  allServedMealsSame,
  decodeMealPlan,
  encodeMealPlan,
  isServed,
  servedMeals,
  unifyMealValues,
  withCooking,
  type MealPlanContext,
  type MealPlanState,
  type MealValues,
} from "@/lib/diet/meal-plan";
import {
  ALL_WEEKDAYS,
  describeSkippedDays,
  describeWeekdays,
  diffSkippedDays,
  WEEKDAY_LABELS,
  type SkippedDays,
} from "@/lib/diet/skips";
import type { DietFieldDefaults, DietFieldOptions } from "./diet-profile-fields";
import { useTerms } from "../terms-context";

/** その食事を提供する曜日の、短い説明 */
function servedSummary(days: readonly number[]): string {
  if (days.length === ALL_WEEKDAYS.length) return "毎日、提供する";
  if (days.length === 0) return "提供しない";
  return `${describeWeekdays(days)}だけ、提供する`;
}

/** 1 食分の内容（主食の炊き方・量、副食、汁物）。項目に name は付けない（送る項目は、親が隠し項目で作る） */
function MealValueFields({
  idPrefix,
  values,
  options,
  riceOf,
  onCookingChange,
  onChange,
}: {
  idPrefix: string;
  values: MealValues;
  options: DietFieldOptions;
  riceOf: (cookingId: string) => boolean;
  onCookingChange: (cooking: string) => void;
  onChange: (patch: Partial<MealValues>) => void;
}) {
  const isRice = riceOf(values.cooking);
  const cookingId = `${idPrefix}-cooking`;
  const portionId = `${idPrefix}-portion`;
  const sideId = `${idPrefix}-side`;
  const soupId = `${idPrefix}-soup`;

  return (
    <div className="form-grid">
      <div className="field">
        <label htmlFor={cookingId}>主食の炊き方</label>
        <select id={cookingId} value={values.cooking} onChange={(e) => onCookingChange(e.target.value)} required>
          {options.cooking.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={portionId}>主食の量</label>
        <select
          id={portionId}
          value={values.portion}
          onChange={(e) => onChange({ portion: e.target.value })}
          disabled={!isRice}
          required={isRice}
        >
          {/* 米を使わない主食は、量なし（空の選択肢で、選択なしを表す） */}
          {!isRice ? <option value="">（量なし）</option> : null}
          {options.portion.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        {!isRice ? <span className="hint">米を使わない主食は、量を選びません。</span> : null}
      </div>
      <div className="field">
        <label htmlFor={sideId}>副食の形態</label>
        <select id={sideId} value={values.side} onChange={(e) => onChange({ side: e.target.value })} required>
          {options.side.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={soupId}>汁物の形態</label>
        <select id={soupId} value={values.soup} onChange={(e) => onChange({ soup: e.target.value })} required>
          {options.soup.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

/**
 * 基本食箋の、「提供する曜日」と「食事（朝・昼・夕）の内容」。
 *   1. 食事ごとに、提供する曜日を選ぶ（初期は、毎日）
 *   2. 提供する食事の内容を入れる。「朝・昼・夕とも同じ内容」なら、1 食分だけ入れる
 * 送る項目は、これまでと同じ（共通 + 食事ごとの上書き + 提供しない食事）。画面の状態から、隠し項目で作る
 * （変換は、src/lib/diet/meal-plan.ts）。
 *
 * compareSkips を渡すと、その曜日（基本食箋の、提供しない曜日）と違う食事に、注意を出す。期間限定の食箋で使う。
 * 期間限定の食箋は、期間中、基本食箋の提供しない曜日を引き継がない（この食箋の曜日だけが使われる）ため。
 */
export function MealPlanFields({
  options,
  defaults,
  compareSkips,
}: {
  options: DietFieldOptions;
  defaults?: DietFieldDefaults;
  compareSkips?: SkippedDays;
}) {
  const uid = useId();
  const terms = useTerms();
  const riceOf = (id: string) => options.cooking.find((c) => c.id === id)?.isRice ?? true;
  const ctx: MealPlanContext = {
    riceOf,
    defaultPortionId: options.defaultPortionId ?? "",
    firstCookingId: options.cooking[0]?.id ?? "",
    firstSideId: options.side[0]?.id ?? "",
    firstSoupId: options.soup[0]?.id ?? "",
  };

  const [initial] = useState(() => decodeMealPlan(defaults, ctx));
  // 提供する食事の内容がすべて同じなら、「同じ内容」で開く
  const [same, setSame] = useState(() => allServedMealsSame(initial));
  const [state, setState] = useState<MealPlanState>(() => (allServedMealsSame(initial) ? unifyMealValues(initial) : initial));
  const [notice, setNotice] = useState<string | null>(null);

  const served = servedMeals(state);
  const noneServed = served.length === 0;
  const skipDifferences = compareSkips
    ? diffSkippedDays(
        compareSkips,
        Object.fromEntries(MEAL_SLOTS.map((m) => [m, ALL_WEEKDAYS.filter((d) => !state.served[m].includes(d))])),
      )
    : [];

  function setDays(meal: MealSlot, days: number[]) {
    setState((prev) => {
      const next: MealPlanState = { ...prev, served: { ...prev.served, [meal]: days } };
      // 「同じ内容」のまま、提供しなかった食事を提供に戻すときは、ほかの食事と同じ内容にする
      if (same && days.length > 0 && !isServed(prev, meal) && servedMeals(prev).length > 0) {
        return { ...next, values: { ...next.values, [meal]: { ...prev.values[servedMeals(prev)[0]] } } };
      }
      return next;
    });
  }

  function toggleDay(meal: MealSlot, day: number) {
    const current = state.served[meal];
    setDays(meal, current.includes(day) ? current.filter((d) => d !== day) : [...current, day].sort((a, b) => a - b));
  }

  /** 「同じ内容」のときは、3 食すべて。そうでなければ、その食事だけ */
  function updateValues(meal: MealSlot, update: (v: MealValues) => MealValues) {
    setNotice(null);
    setState((prev) => {
      const values = { ...prev.values };
      for (const m of same ? MEAL_SLOTS : [meal]) values[m] = update(prev.values[m]);
      return { ...prev, values };
    });
  }

  function toggleSame(on: boolean) {
    if (!on) {
      setNotice(null);
      setSame(false);
      return;
    }
    if (!allServedMealsSame(state)) {
      setNotice(`${MEAL_LABELS[served[0]]}の内容にそろえました。`);
    }
    setState((prev) => unifyMealValues(prev));
    setSame(true);
  }

  const hidden = encodeMealPlan(state, riceOf);
  const sharedMeal = served[0] ?? "asa";
  const sharedLabel = `${served.map((m) => MEAL_LABELS[m]).join("・")}（共通）`;

  return (
    <>
      {hidden.map(([name, value], i) => (
        <input key={`${name}-${i}`} type="hidden" name={name} value={value} />
      ))}

      <fieldset className="group">
        <legend>1. 提供する曜日</legend>
        <p className="muted" style={{ marginTop: 0 }}>
          食事ごとに、提供する曜日を選んでください（初期は、毎日）。毎朝は食べない、毎週火曜の昼は食べない、のときは、その曜日を外します。
          一時的な欠食（入院など）は、ここではなく、「{terms.request}を入力」の「欠食」から出します。
        </p>
        <div className="weekday-rows">
          {MEAL_SLOTS.map((meal) => (
            <div className="weekday-row" key={meal}>
              <span className="weekday-row-label">{MEAL_LABELS[meal]}</span>
              <div className="weekday-chips" role="group" aria-label={`${MEAL_LABELS[meal]}食を提供する曜日`}>
                {ALL_WEEKDAYS.map((d) => (
                  <label className="check-pill" key={d}>
                    <input
                      type="checkbox"
                      checked={state.served[meal].includes(d)}
                      onChange={() => toggleDay(meal, d)}
                    />
                    <span>{WEEKDAY_LABELS[d - 1]}</span>
                  </label>
                ))}
              </div>
              <div className="weekday-row-actions">
                <button
                  type="button"
                  className="button secondary small"
                  onClick={() => setDays(meal, [...ALL_WEEKDAYS])}
                >
                  毎日
                </button>
                <button type="button" className="button secondary small" onClick={() => setDays(meal, [])}>
                  提供しない
                </button>
              </div>
              <span className="muted weekday-row-summary">{servedSummary(state.served[meal])}</span>
            </div>
          ))}
        </div>
        {skipDifferences.length > 0 ? (
          <div className="banner warn" role="status" style={{ fontSize: "0.85rem" }}>
            <p style={{ margin: 0 }}>
              基本食箋と、提供する曜日が違います。期間限定の食箋は、期間中、基本食箋の曜日を引き継がず、ここで選んだ曜日だけが使われます。
            </p>
            <ul style={{ margin: "0.3rem 0 0", paddingLeft: "1.2rem" }}>
              {skipDifferences.map((d) => (
                <li key={d.meal}>
                  {MEAL_LABELS[d.meal]}: 基本食箋は「{describeSkippedDays(d.base)}」、この食箋は「{describeSkippedDays(d.next)}」
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {noneServed ? (
          <p className="banner warn" role="alert" style={{ fontSize: "0.85rem" }}>
            提供する食事が、1 つもありません。食事を止めるときは、退所の手続きを使います。
          </p>
        ) : null}
      </fieldset>

      <fieldset className="group">
        <legend>2. 食事の内容</legend>

        {served.length >= 2 ? (
          <div style={{ marginBottom: "0.85rem" }}>
            <label className="check-pill" style={{ display: "inline-flex" }}>
              <input type="checkbox" checked={same} onChange={(e) => toggleSame(e.target.checked)} />
              <span>朝・昼・夕とも同じ内容</span>
            </label>
            {notice ? (
              <span className="hint" role="status" style={{ marginLeft: "0.6rem" }}>
                {notice}
              </span>
            ) : null}
          </div>
        ) : null}

        {noneServed ? (
          <p className="muted" style={{ marginTop: 0 }}>
            提供する食事がないので、内容は入力しません。
          </p>
        ) : same ? (
          <fieldset className="group" style={{ marginBottom: 0 }}>
            <legend>{sharedLabel}</legend>
            <MealValueFields
              idPrefix={`${uid}-shared`}
              values={state.values[sharedMeal]}
              options={options}
              riceOf={riceOf}
              onCookingChange={(c) => updateValues(sharedMeal, (v) => withCooking(v, c, ctx))}
              onChange={(patch) => updateValues(sharedMeal, (v) => ({ ...v, ...patch }))}
            />
          </fieldset>
        ) : (
          // 「同じ内容」と同じ入力欄を、朝・昼・夕の分、縦に並べる
          <div>
            {MEAL_SLOTS.map((meal, i) => (
              <fieldset
                className="group"
                key={meal}
                style={i === MEAL_SLOTS.length - 1 ? { marginBottom: 0 } : undefined}
              >
                <legend>{MEAL_LABELS[meal]}</legend>
                {isServed(state, meal) ? (
                  <MealValueFields
                    idPrefix={`${uid}-${meal}`}
                    values={state.values[meal]}
                    options={options}
                    riceOf={riceOf}
                    onCookingChange={(c) => updateValues(meal, (v) => withCooking(v, c, ctx))}
                    onChange={(patch) => updateValues(meal, (v) => ({ ...v, ...patch }))}
                  />
                ) : (
                  <p className="muted" style={{ marginTop: 0 }}>
                    提供しない食事なので、入力は不要です。
                  </p>
                )}
              </fieldset>
            ))}
          </div>
        )}
      </fieldset>
    </>
  );
}
