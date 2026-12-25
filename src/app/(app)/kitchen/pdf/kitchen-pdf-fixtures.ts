import type { MealSlot } from "@/lib/diet/labels";
import type { PlatingRosterRow, PlatingSlotInfo } from "@/lib/meals/queries";
import type { DaySummary, MealSummary } from "@/lib/meals/summary";

/** 調理指示 PDF のテスト用の見本データ（モデルのテストと、PDF 生成のテストで共有する） */

export const slot = (meal: MealSlot, over: Partial<PlatingSlotInfo> = {}): PlatingSlotInfo => ({
  meal,
  cancelled: false,
  issue: null,
  staple: "普通",
  stapleColor: "#ffffff",
  side: "普",
  soup: "具あり",
  signature: "普通|普|具あり",
  ...over,
});

export const row = (
  id: string,
  name: string,
  floor: number | null,
  room: number | null,
  over: Partial<PlatingRosterRow> = {},
): PlatingRosterRow => ({
  residentId: id,
  name,
  furigana: null,
  room,
  floor,
  allergyStatus: "none",
  allergens: [],
  allergyNote: null,
  restrictions: [],
  utensils: ["スプーン"],
  cardNote: "刻み注意",
  meals: { asa: slot("asa"), hiru: slot("hiru"), yoru: slot("yoru") },
  snack: true,
  hasCancelled: false,
  hasIssue: false,
  hasMealDiff: false,
  ...over,
});

export const meal = (m: MealSlot, over: Partial<MealSummary> = {}): MealSummary => ({
  meal: m,
  served: 40,
  cancelled: 0,
  cook: 41,
  issues: 0,
  staples: [{ label: "普通", color: "#ffffff", count: 40 }],
  sides: [{ name: "普", count: 40 }],
  soups: [{ name: "具あり", count: 40 }],
  rice: [
    { cookingName: "白飯", servings: 41, grams: 6150, go: 41, waterMl: 7380 },
  ],
  ...over,
});

export const day = (over: { snack?: number; issues?: Partial<Record<MealSlot, number>> } = {}): DaySummary => ({
  meals: {
    asa: meal("asa", { issues: over.issues?.asa ?? 0 }),
    hiru: meal("hiru", { issues: over.issues?.hiru ?? 0 }),
    yoru: meal("yoru", { issues: over.issues?.yoru ?? 0 }),
  },
  snack: over.snack ?? 3,
});
