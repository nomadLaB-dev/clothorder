/** 食事の区分（DB の enum meal_slot と対応） */
export const MEAL_SLOTS = ["asa", "hiru", "yoru"] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

export const MEAL_LABELS: Record<MealSlot, string> = {
  asa: "朝",
  hiru: "昼",
  yoru: "夕",
};

export function isMealSlot(value: unknown): value is MealSlot {
  return typeof value === "string" && (MEAL_SLOTS as readonly string[]).includes(value);
}

/**
 * 主食の表記: 「炊き方（量の略称）」。例: 「軟飯（大）」。
 * 量が普通のとき（略称が空）や、米を使わない主食（量なし）は、括弧を付けない。
 */
export function stapleLabel(cookingLabel: string, portionLabel?: string | null): string {
  const portion = portionLabel?.trim();
  return portion ? `${cookingLabel}（${portion}）` : cookingLabel;
}
