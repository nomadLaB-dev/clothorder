import { mealSlotIndex } from "@/lib/dates/meal-slot";
import { MEAL_LABELS, type MealSlot } from "@/lib/diet/labels";
import type { RequestKind } from "./kinds";

/** 入所期間（residency_periods の、日付と食事の部分） */
export interface StayPeriod {
  start_date: string;
  start_meal: MealSlot;
  end_date: string | null; // null = 入所中（継続）
  end_meal: MealSlot | null;
}

export interface StaySlot {
  date: string;
  meal: MealSlot;
}

/**
 * 入所期間の外の食事の変更を断る種類。DB の private.apply_request（assert_within_stay）と同じ。
 * 入所・退所・アレルギーの変更は、すでに起きたことを後から登録する運用があるので、対象にしない。
 */
const CHECKS_STAY: Record<RequestKind, boolean> = {
  admission: false,
  discharge: false,
  diet_change: true,
  allergy_change: false,
  temporary_change: true,
  cancellation: true,
  resume: true,
  // おやつは日単位。入所期間の検査は、DB（private.assert_snack_day_in_stay）が行う
  snack_change: false,
};

export function checksStay(kind: RequestKind): boolean {
  return CHECKS_STAY[kind];
}

const slotIndex = (s: StaySlot) => mealSlotIndex(s.date, s.meal);

/**
 * from〜to（両端を含む）が、1 つの入所期間に収まっているか。
 * to が null のときは、from の 1 食だけを見る（終わりのない変更は、始まりが入所期間の中にあればよい）。
 * DB の private.assert_within_stay と、同じ規則。
 */
export function isWithinStay(periods: readonly StayPeriod[], from: StaySlot, to: StaySlot | null): boolean {
  const lo = slotIndex(from);
  const hi = to ? slotIndex(to) : lo;
  return periods.some((p) => {
    const start = mealSlotIndex(p.start_date, p.start_meal);
    const end = p.end_date && p.end_meal ? mealSlotIndex(p.end_date, p.end_meal) : Number.POSITIVE_INFINITY;
    return start <= lo && hi <= end;
  });
}

const monthDay = (date: string) => {
  const [, m, d] = date.split("-").map(Number);
  return `${m}月${d}日`;
};

/**
 * 入所期間の外のとき、理由を、人が読める文にする。入所期間の中なら null。DB の例外の文と、同じ書き方。
 * 期間が複数あるときは、いちばん新しい入所期間を基準にする。
 */
export function describeStayViolation(
  periods: readonly StayPeriod[],
  from: StaySlot,
  to: StaySlot | null,
): string | null {
  if (isWithinStay(periods, from, to)) return null;
  if (periods.length === 0) return "この利用者には、入所の記録がありません。";

  const last = [...periods].sort(
    (a, b) => mealSlotIndex(a.start_date, a.start_meal) - mealSlotIndex(b.start_date, b.start_meal),
  )[periods.length - 1];

  const hi = slotIndex(to ?? from);
  if (last.end_date && last.end_meal && hi > mealSlotIndex(last.end_date, last.end_meal)) {
    return `退所後の食事は、変更できません（最後の提供は、${monthDay(last.end_date)}の${MEAL_LABELS[last.end_meal]}食です）。`;
  }
  if (slotIndex(from) < mealSlotIndex(last.start_date, last.start_meal)) {
    return `入所前の食事は、変更できません（入所は、${monthDay(last.start_date)}の${MEAL_LABELS[last.start_meal]}食からです）。`;
  }
  return "入所期間の外の食事は、変更できません。";
}

/**
 * 今日（以降）に、まだ食事を提供する入所期間があるか。
 * 依頼の画面で、退所済みの利用者を、選択肢から外すために使う（入所前の利用者は、残す）。
 */
export function hasMealsFrom(periods: readonly StayPeriod[], today: string): boolean {
  return periods.some((p) => p.end_date === null || p.end_date >= today);
}
