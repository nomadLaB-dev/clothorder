import { MEAL_LABELS, MEAL_SLOTS, type MealSlot } from "./labels";

/**
 * 基本食箋の「提供しない食事」（毎日・曜日指定）。食事（朝・昼・夕）ごとに、1 つ。
 * 曜日は 1（月）〜 7（日）。DB には、ビット（月 = 1、火 = 2、水 = 4 … 日 = 64。毎日 = 127）で持つ。
 */
export interface SkipJson {
  meal: MealSlot;
  /** 1（月）〜 7（日）。小さい順 */
  weekdays: number[];
}

export const WEEKDAY_LABELS = ["月", "火", "水", "木", "金", "土", "日"] as const;
export const ALL_WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

/** DB のビット（1〜127）→ 曜日（1〜7）の配列 */
export function maskToWeekdays(mask: number): number[] {
  const days: number[] = [];
  for (let d = 1; d <= 7; d++) if ((mask >> (d - 1)) & 1) days.push(d);
  return days;
}

/** 曜日（1〜7）の配列 → DB のビット。範囲外・重複は、無視しない（0 を返して、呼び出し側に気づかせる） */
export function weekdaysToMask(days: readonly number[]): number {
  let mask = 0;
  for (const d of days) {
    if (!Number.isInteger(d) || d < 1 || d > 7) return 0;
    mask |= 1 << (d - 1);
  }
  return mask;
}

/** 「毎日」「火曜」「月・水・金曜」 */
export function describeWeekdays(days: readonly number[]): string {
  const sorted = [...new Set(days)].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
  if (sorted.length === 7) return "毎日";
  if (sorted.length === 0) return "（曜日なし）";
  return `${sorted.map((d) => WEEKDAY_LABELS[d - 1]).join("・")}曜`;
}

/** 食事順（朝・昼・夕）に並べた、「朝（毎日）」「昼（火曜）」 */
export function describeSkips(skips: readonly SkipJson[] | undefined): string[] {
  if (!skips) return [];
  const order = new Map(MEAL_SLOTS.map((m, i) => [m, i]));
  return [...skips]
    .sort((a, b) => (order.get(a.meal) ?? 0) - (order.get(b.meal) ?? 0))
    .map((s) => `${MEAL_LABELS[s.meal]}（${describeWeekdays(s.weekdays)}）`);
}

/** 食事ごとの、提供しない曜日（1〜7）。入っていない食事は、毎日提供する */
export type SkippedDays = Partial<Record<MealSlot, readonly number[]>>;

export interface SkipDifference {
  meal: MealSlot;
  /** 比べる元（基本食箋）の、提供しない曜日 */
  base: number[];
  /** 入力中の食箋の、提供しない曜日 */
  next: number[];
}

function normalizeDays(days: readonly number[] | undefined): number[] {
  return [...new Set(days ?? [])].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
}

/** 食事順（朝・昼・夕）に、提供しない曜日が違う食事だけを返す。同じなら、空 */
export function diffSkippedDays(base: SkippedDays | undefined, next: SkippedDays | undefined): SkipDifference[] {
  const result: SkipDifference[] = [];
  for (const meal of MEAL_SLOTS) {
    const b = normalizeDays(base?.[meal]);
    const n = normalizeDays(next?.[meal]);
    if (b.length !== n.length || b.some((d, i) => d !== n[i])) result.push({ meal, base: b, next: n });
  }
  return result;
}

/** 「毎日、提供する」「火曜は提供しない」「提供しない（毎日）」 */
export function describeSkippedDays(days: readonly number[]): string {
  const sorted = normalizeDays(days);
  if (sorted.length === 0) return "毎日、提供する";
  if (sorted.length === 7) return "提供しない（毎日）";
  return `${describeWeekdays(sorted)}は提供しない`;
}
