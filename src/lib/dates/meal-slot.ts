import { jstMidnight } from "./jst";
import type { MealSlot } from "@/lib/diet/labels";

const MEAL_INDEX: Record<MealSlot, number> = { asa: 0, hiru: 1, yoru: 2 };
const DAY_MS = 24 * 60 * 60 * 1000;
const EPOCH = Date.UTC(2000, 0, 1);

/**
 * 日付 + 食事 を、時系列で比べられる通し番号にする（日付 × 3 + 朝 0／昼 1／夕 2）。
 * DB の public.meal_slot_index() と、同じ計算。
 */
export function mealSlotIndex(date: string, meal: MealSlot): number {
  const midnight = jstMidnight(date); // 形式・存在しない日付の検証を兼ねる
  // 日本時間の 0:00 を、UTC の日付に直して、日数を数える
  const [y, m, d] = date.split("-").map(Number);
  void midnight;
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / DAY_MS) * 3 + MEAL_INDEX[meal];
}
