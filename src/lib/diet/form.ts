import { isAllergyStatus, type AllergyStatus } from "./describe";
import { MEAL_LABELS, MEAL_SLOTS, type MealSlot } from "./labels";
import { ALL_WEEKDAYS, type SkipJson } from "./skips";

/**
 * 基本食箋のフォーム（FormData）を、DB の関数（create_resident。手順 4 で、依頼の関数も）に渡す JSON にする。
 *
 * フォームの項目名:
 *   staple_cooking_type_id / staple_portion_size_id / side_form_id / soup_form_id
 *   card_note / utensil_ids（複数）/ restriction_ids（複数）
 *   食事ごとの上書き: meal_{asa|hiru|yoru}_{staple_cooking_type_id|staple_portion_size_id|side_form_id|soup_form_id}
 *   ※ おやつは、基本食箋の一部ではない（専用のデータ。snack_change の依頼、または、入所の依頼の profile.snack）
 *   提供しない食事: skip_{asa|hiru|yoru}（"" = 提供する / "daily" = 毎日提供しない / "weekdays" = 曜日を指定）
 *     ・曜日: skip_{asa|hiru|yoru}_days（複数。"1"（月）〜 "7"（日））
 */
export interface MealOverrideJson {
  staple_cooking_type_id?: string;
  staple_portion_size_id?: string;
  side_form_id?: string;
  soup_form_id?: string;
}

export interface DietProfileJson {
  staple_cooking_type_id: string;
  staple_portion_size_id: string | null;
  side_form_id: string;
  soup_form_id: string;
  card_note: string | null;
  utensil_ids: string[];
  restriction_ids: string[];
  meals: Partial<Record<MealSlot, MealOverrideJson>>;
  /** 提供しない食事（食事ごとに 1 つ。毎日・曜日指定）。なければ、空 */
  skips: SkipJson[];
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

function text(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function ids(formData: FormData, name: string): string[] {
  return formData
    .getAll(name)
    .filter((v): v is string => typeof v === "string" && v.trim() !== "")
    .map((v) => v.trim());
}

export function parseDietProfileForm(formData: FormData): ParseResult<DietProfileJson> {
  const cooking = text(formData, "staple_cooking_type_id");
  const side = text(formData, "side_form_id");
  const soup = text(formData, "soup_form_id");

  if (!cooking) return { ok: false, error: "主食の炊き方を選んでください。" };
  if (!side) return { ok: false, error: "副食の形態を選んでください。" };
  if (!soup) return { ok: false, error: "汁物の形態を選んでください。" };

  const meals: DietProfileJson["meals"] = {};
  for (const meal of MEAL_SLOTS) {
    const override: MealOverrideJson = {};
    const c = text(formData, `meal_${meal}_staple_cooking_type_id`);
    const p = text(formData, `meal_${meal}_staple_portion_size_id`);
    const s = text(formData, `meal_${meal}_side_form_id`);
    const o = text(formData, `meal_${meal}_soup_form_id`);
    if (c) override.staple_cooking_type_id = c;
    if (p) override.staple_portion_size_id = p;
    if (s) override.side_form_id = s;
    if (o) override.soup_form_id = o;
    if (Object.keys(override).length > 0) meals[meal] = override;
  }

  const skips: SkipJson[] = [];
  for (const meal of MEAL_SLOTS) {
    const mode = text(formData, `skip_${meal}`);
    if (mode === "daily") {
      skips.push({ meal, weekdays: [...ALL_WEEKDAYS] });
    } else if (mode === "weekdays") {
      const days = [
        ...new Set(
          ids(formData, `skip_${meal}_days`)
            .map(Number)
            .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7),
        ),
      ].sort((a, b) => a - b);
      if (days.length === 0) {
        return { ok: false, error: `${MEAL_LABELS[meal]}の「提供しない曜日」を、1 つ以上選んでください。` };
      }
      skips.push({ meal, weekdays: days });
    }
  }

  return {
    ok: true,
    value: {
      staple_cooking_type_id: cooking,
      staple_portion_size_id: text(formData, "staple_portion_size_id") || null,
      side_form_id: side,
      soup_form_id: soup,
      card_note: text(formData, "card_note") || null,
      utensil_ids: ids(formData, "utensil_ids"),
      restriction_ids: ids(formData, "restriction_ids"),
      meals,
      skips,
    },
  };
}

/**
 * アレルギー（人に付く情報）のフォーム。基本食箋とは、別に扱う。
 *   allergy_status（unconfirmed / none / present。必須）/ allergen_ids（複数）/ allergy_note
 */
export interface AllergyJson {
  status: AllergyStatus;
  allergen_ids: string[];
  note: string | null;
}

export function parseAllergyForm(formData: FormData): ParseResult<AllergyJson> {
  // 必ず明示的に選ばせる（未入力のまま、登録させない）
  const status = text(formData, "allergy_status");
  if (!isAllergyStatus(status)) {
    return { ok: false, error: "アレルギーの確認状況（未確認・なし・あり）を選んでください。" };
  }

  const allergenIds = ids(formData, "allergen_ids");
  if (status === "present" && allergenIds.length === 0) {
    return { ok: false, error: "アレルギーが「あり」のときは、アレルゲンを 1 つ以上選んでください。" };
  }

  return {
    ok: true,
    value: {
      status,
      // 「あり」でないときは、チェックが残っていても、送らない
      allergen_ids: status === "present" ? allergenIds : [],
      note: status === "present" ? text(formData, "allergy_note") || null : null,
    },
  };
}
