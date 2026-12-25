import { MEAL_SLOTS, type MealSlot } from "@/lib/diet/labels";

/**
 * 調理指示画面の表示対象。
 * "all" は朝・昼・夕の全食、"snack" はおやつ、それ以外はその食事だけの個別ビュー。
 */
export type MealFocus = "all" | MealSlot | "snack";

/** タブの並び順。おやつは昼食と夕食の間に置く。 */
export const MEAL_TABS: readonly MealFocus[] = ["all", "asa", "hiru", "snack", "yoru"];

/** ?meal= の値を解釈する。不正な値や未指定は "all"（全食）にする。 */
export function parseMealFocus(value: string | undefined): MealFocus {
  return (MEAL_TABS as readonly string[]).includes(value ?? "") ? (value as MealFocus) : "all";
}

/** 表示対象のうち、朝・昼・夕の食事スロット（全食なら 3 食、おやつなら空）。 */
export function focusedMealSlots(focus: MealFocus): readonly MealSlot[] {
  if (focus === "all") return MEAL_SLOTS;
  if (focus === "snack") return [];
  return [focus];
}

/** 配膳・食箋の一覧の並び順。"room" は部屋順（既定）、"floor" は階ごと（階 → 部屋の順）。 */
export type RosterSort = "room" | "floor";

/** ?sort= の値を解釈する。不正な値や未指定は "room"（部屋順）にする。 */
export function parseRosterSort(value: string | undefined): RosterSort {
  return value === "floor" ? "floor" : "room";
}

/**
 * 調理指示 PDF の出力範囲。"view" は画面の表示（食事のタブ）に追従、"all" は全体（全食 + おやつ）。
 */
export type PdfScope = "view" | "all";

/** ?scope= の値を解釈する。"all" 以外は、画面の表示に追従する。 */
export function parsePdfScope(value: string | undefined): PdfScope {
  return value === "all" ? "all" : "view";
}

/**
 * 調理指示 PDF（/kitchen/pdf）の URL を組み立てる。
 * 日付は必ず付ける（画面を開いたあと日付が変わっても、見ていた日の PDF が出るように）。
 * 全体（scope=all）のときは、食事の指定（meal）は意味がないので、付けない。
 */
export function kitchenPdfHref(date: string, meal: MealFocus, sort: RosterSort, scope: PdfScope = "view"): string {
  const params = new URLSearchParams({ date });
  if (scope === "all") {
    params.set("scope", "all");
  } else if (meal !== "all") {
    params.set("meal", meal);
  }
  if (sort !== "room") params.set("sort", sort);
  return `/kitchen/pdf?${params.toString()}`;
}

/**
 * /kitchen の URL を組み立てる。個別ビュー（meal）と一覧の並び順（sort）は、日付を変えても維持する。
 * 既定の値（全食・部屋順）は、URL に出さない。
 */
export function kitchenHref(date: string | null, meal: MealFocus, sort: RosterSort = "room"): string {
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  if (meal !== "all") params.set("meal", meal);
  if (sort !== "room") params.set("sort", sort);
  const qs = params.toString();
  return qs ? `/kitchen?${qs}` : "/kitchen";
}
