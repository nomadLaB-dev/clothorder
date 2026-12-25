import { MEAL_SLOTS, type MealSlot } from "./labels";
import { ALL_WEEKDAYS } from "./skips";

/**
 * 基本食箋の入力欄（画面）の状態と、フォームの項目（parseDietProfileForm が読む）との変換。
 *
 * 画面は、食事（朝・昼・夕）ごとに「提供する曜日」と「内容（主食・副食・汁物）」を持つ。
 * DB（と parseDietProfileForm）は、「共通の内容 + 食事ごとの上書き + 提供しない食事」で持つので、
 * 送るときに、encodeMealPlan で、その形の項目名に直す（サーバー・DB は、変えない）。
 */

/** 1 食の内容。portion が空文字なら、量なし（米を使わない主食） */
export interface MealValues {
  cooking: string;
  portion: string;
  side: string;
  soup: string;
}

export interface MealPlanState {
  /** 食事ごとの、提供する曜日（1（月）〜 7（日）。小さい順）。空なら、その食事は、提供しない */
  served: Record<MealSlot, number[]>;
  /** 食事ごとの内容。提供しない食事の分も、持つ（あとで提供に戻したときの初期値） */
  values: Record<MealSlot, MealValues>;
}

/** 既存の基本食箋（DietFieldDefaults の、この変換で使う部分） */
export interface MealPlanDefaults {
  cooking?: string;
  portion?: string;
  side?: string;
  soup?: string;
  meals?: Partial<
    Record<MealSlot, { cooking?: string; portion?: string; side?: string; soup?: string }>
  >;
  /** 提供しない食事（食事ごとの、曜日 1〜7）。毎日は、7 つすべて */
  skips?: Partial<Record<MealSlot, number[]>>;
}

export interface MealPlanContext {
  /** その炊き方が、米を使うか（量を選ぶか） */
  riceOf: (cookingId: string) => boolean;
  /** 量の初期値（「普通」）。なければ、空 */
  defaultPortionId: string;
  /** 何も入っていないときの初期値（選択肢の先頭） */
  firstCookingId: string;
  firstSideId: string;
  firstSoupId: string;
}

function sortedDays(days: readonly number[]): number[] {
  return [...new Set(days)].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort((a, b) => a - b);
}

/** 炊き方に合わせて、量を整える（米を使わないなら、空。米を使うのに空なら、初期値） */
function normalizePortion(cooking: string, portion: string, ctx: MealPlanContext): string {
  if (!ctx.riceOf(cooking)) return "";
  return portion || ctx.defaultPortionId;
}

/** 炊き方を変えたときの、1 食の内容（量を、新しい炊き方に合わせる） */
export function withCooking(values: MealValues, cooking: string, ctx: MealPlanContext): MealValues {
  return { ...values, cooking, portion: normalizePortion(cooking, values.portion, ctx) };
}

/** 既存の基本食箋（または、何もない状態）から、画面の状態を作る */
export function decodeMealPlan(defaults: MealPlanDefaults | undefined, ctx: MealPlanContext): MealPlanState {
  const d = defaults ?? {};
  const commonCooking = d.cooking || ctx.firstCookingId;
  const common: MealValues = {
    cooking: commonCooking,
    portion: normalizePortion(commonCooking, d.portion ?? "", ctx),
    side: d.side || ctx.firstSideId,
    soup: d.soup || ctx.firstSoupId,
  };

  const values = {} as Record<MealSlot, MealValues>;
  const served = {} as Record<MealSlot, number[]>;
  for (const meal of MEAL_SLOTS) {
    const o = d.meals?.[meal];
    const cooking = o?.cooking || common.cooking;
    // 炊き方を上書きしているなら、量は、共通から引き継がない（DB の規則と同じ）
    const portion = o?.cooking ? (o.portion ?? "") : (o?.portion ?? common.portion);
    values[meal] = {
      cooking,
      portion: normalizePortion(cooking, portion, ctx),
      side: o?.side || common.side,
      soup: o?.soup || common.soup,
    };

    const skipped = new Set(sortedDays(d.skips?.[meal] ?? []));
    served[meal] = ALL_WEEKDAYS.filter((day) => !skipped.has(day));
  }
  return { served, values };
}

export function isServed(state: MealPlanState, meal: MealSlot): boolean {
  return state.served[meal].length > 0;
}

/** 提供する食事（朝・昼・夕の順） */
export function servedMeals(state: MealPlanState): MealSlot[] {
  return MEAL_SLOTS.filter((m) => isServed(state, m));
}

export function mealValuesEqual(a: MealValues, b: MealValues): boolean {
  return a.cooking === b.cooking && a.portion === b.portion && a.side === b.side && a.soup === b.soup;
}

/** 提供する食事の内容が、すべて同じか（提供する食事がなければ、同じ） */
export function allServedMealsSame(state: MealPlanState): boolean {
  const meals = servedMeals(state);
  return meals.every((m) => mealValuesEqual(state.values[m], state.values[meals[0]]));
}

/** 提供する食事の内容を、同じにする（提供しない食事の分も。基準は、提供する最初の食事） */
export function unifyMealValues(state: MealPlanState): MealPlanState {
  const base = state.values[servedMeals(state)[0] ?? "asa"];
  return { ...state, values: { asa: { ...base }, hiru: { ...base }, yoru: { ...base } } };
}

/**
 * 画面の状態を、フォームの項目（名前, 値）にする。parseDietProfileForm と、項目名が対応している。
 *   ・共通の内容 = 提供する最初の食事の内容（1 つも提供しないときは、朝の内容）
 *   ・食事ごとの上書き = 共通と違う項目だけ
 *   ・提供しない食事 = 提供する曜日から、逆に求める（毎日提供する → なし / 1 日も提供しない → daily / それ以外 → weekdays）
 */
export function encodeMealPlan(state: MealPlanState, riceOf: (cookingId: string) => boolean): Array<[string, string]> {
  const fields: Array<[string, string]> = [];
  const served = servedMeals(state);
  const baseMeal = served[0] ?? "asa";
  const common = state.values[baseMeal];

  fields.push(["staple_cooking_type_id", common.cooking]);
  if (riceOf(common.cooking) && common.portion) fields.push(["staple_portion_size_id", common.portion]);
  fields.push(["side_form_id", common.side]);
  fields.push(["soup_form_id", common.soup]);

  for (const meal of served) {
    if (meal === baseMeal) continue;
    const v = state.values[meal];
    if (v.cooking !== common.cooking) {
      fields.push([`meal_${meal}_staple_cooking_type_id`, v.cooking]);
      // 炊き方を変えるときは、量も（米を使うときだけ）送る
      if (riceOf(v.cooking) && v.portion) fields.push([`meal_${meal}_staple_portion_size_id`, v.portion]);
    } else if (riceOf(v.cooking) && v.portion && v.portion !== common.portion) {
      fields.push([`meal_${meal}_staple_portion_size_id`, v.portion]);
    }
    if (v.side !== common.side) fields.push([`meal_${meal}_side_form_id`, v.side]);
    if (v.soup !== common.soup) fields.push([`meal_${meal}_soup_form_id`, v.soup]);
  }

  for (const meal of MEAL_SLOTS) {
    const days = sortedDays(state.served[meal]);
    if (days.length === ALL_WEEKDAYS.length) continue;
    if (days.length === 0) {
      fields.push([`skip_${meal}`, "daily"]);
      continue;
    }
    fields.push([`skip_${meal}`, "weekdays"]);
    for (const day of ALL_WEEKDAYS) {
      if (!days.includes(day)) fields.push([`skip_${meal}_days`, String(day)]);
    }
  }

  return fields;
}
