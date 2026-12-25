import type { Masters } from "./queries";

/**
 * フォームの選択肢（有効なマスタだけ）と、既定値。
 * 無効になったマスタは、新しい食箋には選べない。
 */
export function buildDietFieldOptions(m: Masters) {
  const active = <T extends { is_active: boolean }>(items: T[]) => items.filter((i) => i.is_active);

  const portions = active(m.portionSizes);
  const defaultPortion = portions.find((p) => p.name === "普通") ?? portions[0];

  return {
    cooking: active(m.cookingTypes).map((c) => ({
      id: c.id,
      label: c.name,
      isRice: c.is_rice,
    })),
    portion: portions.map((p) => ({ id: p.id, label: p.name })),
    side: active(m.sideForms).map((s) => ({ id: s.id, label: s.name })),
    soup: active(m.soupForms).map((s) => ({ id: s.id, label: s.name })),
    utensil: active(m.utensils).map((u) => ({ id: u.id, label: u.name })),
    restriction: active(m.restrictions).map((r) => ({ id: r.id, label: r.name })),
    defaultPortionId: defaultPortion?.id ?? null,
  };
}

/** アレルゲンの選択肢（有効なものだけ。区分ごとに分けて表示する） */
export function buildAllergenOptions(m: Masters) {
  return m.allergens
    .filter((a) => a.is_active)
    .map((a) => ({
      id: a.id,
      label: a.name,
      category: a.category as "mandatory" | "recommended" | "custom",
    }));
}
