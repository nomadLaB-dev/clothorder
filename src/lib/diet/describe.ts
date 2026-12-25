import { stapleLabel, type MealSlot } from "./labels";
import { describeSkips, type SkipJson } from "./skips";

/** 画面表示に必要な、マスタの最小限の情報 */
export interface CookingTypeInfo {
  id: string;
  name: string;
  card_label: string;
  color: string;
  is_rice: boolean;
}
export interface PortionInfo {
  id: string;
  name: string;
  card_label: string;
}
export interface FormInfo {
  id: string;
  name: string;
  card_label?: string;
  color?: string;
}
export interface NamedInfo {
  id: string;
  name: string;
}

export interface MasterLookup {
  cooking: ReadonlyMap<string, CookingTypeInfo>;
  portion: ReadonlyMap<string, PortionInfo>;
  side: ReadonlyMap<string, FormInfo>;
  soup: ReadonlyMap<string, FormInfo>;
  utensil: ReadonlyMap<string, NamedInfo>;
  restriction: ReadonlyMap<string, NamedInfo>;
  allergen: ReadonlyMap<string, NamedInfo>;
}

export function toMap<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  return new Map(items.map((i) => [i.id, i]));
}

/** 基本食箋（版）の、画面表示に必要な項目 */
export type AllergyStatus = "unconfirmed" | "none" | "present";

export const ALLERGY_STATUS_LABELS: Record<AllergyStatus, string> = {
  unconfirmed: "未確認",
  none: "なし",
  present: "あり",
};

export function isAllergyStatus(value: unknown): value is AllergyStatus {
  return value === "unconfirmed" || value === "none" || value === "present";
}

export interface ProfileLike {
  staple_cooking_type_id: string;
  staple_portion_size_id: string | null;
  side_form_id: string;
  soup_form_id: string;
  card_note: string | null;
  utensil_ids: readonly string[];
  restriction_ids: readonly string[];
  meals: ReadonlyArray<{
    meal: MealSlot;
    staple_cooking_type_id: string | null;
    staple_portion_size_id: string | null;
    side_form_id: string | null;
    soup_form_id: string | null;
  }>;
  /** 提供しない食事（毎日・曜日指定）。なければ、なし */
  skips?: ReadonlyArray<SkipJson>;
}

export interface ProfileDescription {
  staple: string;
  stapleColor: string;
  side: string;
  soup: string;
  utensils: string[];
  restrictions: string[];
  cardNote: string | null;
  /** 食事ごとに、共通と違う部分 */
  overrides: Array<{ meal: MealSlot; parts: string[] }>;
  /** 提供しない食事。例: 「朝（毎日）」「昼（火曜）」 */
  skips: string[];
}

const UNKNOWN = "（不明）";

export function describeProfile(profile: ProfileLike, lookup: MasterLookup): ProfileDescription {
  const cooking = lookup.cooking.get(profile.staple_cooking_type_id);
  const portion = profile.staple_portion_size_id
    ? lookup.portion.get(profile.staple_portion_size_id)
    : undefined;

  const overrides = profile.meals.map((m) => {
    const parts: string[] = [];
    if (m.staple_cooking_type_id) {
      const c = lookup.cooking.get(m.staple_cooking_type_id);
      const p = m.staple_portion_size_id ? lookup.portion.get(m.staple_portion_size_id) : undefined;
      parts.push(`主食 ${c ? stapleLabel(c.card_label, p?.card_label) : UNKNOWN}`);
    } else if (m.staple_portion_size_id) {
      parts.push(`主食の量 ${lookup.portion.get(m.staple_portion_size_id)?.name ?? UNKNOWN}`);
    }
    if (m.side_form_id) parts.push(`副食 ${lookup.side.get(m.side_form_id)?.name ?? UNKNOWN}`);
    if (m.soup_form_id) parts.push(`汁物 ${lookup.soup.get(m.soup_form_id)?.name ?? UNKNOWN}`);
    return { meal: m.meal, parts };
  });

  const order: Record<MealSlot, number> = { asa: 0, hiru: 1, yoru: 2 };
  overrides.sort((a, b) => order[a.meal] - order[b.meal]);

  return {
    staple: cooking ? stapleLabel(cooking.card_label, portion?.card_label) : UNKNOWN,
    stapleColor: cooking?.color ?? "#FFFFFF",
    side: lookup.side.get(profile.side_form_id)?.name ?? UNKNOWN,
    soup: lookup.soup.get(profile.soup_form_id)?.name ?? UNKNOWN,
    utensils: profile.utensil_ids.map((id) => lookup.utensil.get(id)?.name ?? UNKNOWN),
    restrictions: profile.restriction_ids.map((id) => lookup.restriction.get(id)?.name ?? UNKNOWN),
    cardNote: profile.card_note,
    overrides,
    skips: describeSkips(profile.skips),
  };
}

/** 利用者のアレルギー（人に付く情報。基本食箋とは別） */
export interface AllergyLike {
  allergy_status: AllergyStatus;
  allergy_note: string | null;
  allergen_ids: readonly string[];
}

export interface AllergyDescription {
  status: AllergyStatus;
  /** 「あり」のときのアレルゲン名（マスタに見つからないものは「（不明）」にして、見落とさない） */
  names: string[];
  note: string | null;
}

export function describeAllergy(allergy: AllergyLike, lookup: MasterLookup): AllergyDescription {
  return {
    status: allergy.allergy_status,
    names: allergy.allergen_ids.map((id) => lookup.allergen.get(id)?.name ?? UNKNOWN),
    note: allergy.allergy_note,
  };
}
