import type { ProfileLike } from "@/lib/diet/describe";
import type { MealSlot } from "@/lib/diet/labels";
import { mealSlotIndex } from "@/lib/dates/meal-slot";
import type { RequestBefore } from "./describe";

/** 変更前の選択に必要な、基本食箋の版（新しい順でなくてよい） */
export type BeforeVersion = ProfileLike & {
  id: string;
  valid_from: string;
  valid_from_meal: MealSlot;
  request_id: string | null;
};

export interface BeforeRequest {
  id: string;
  kind: string;
  status: string;
  start_date: string | null;
  start_meal: MealSlot | null;
}

export interface BeforeResident {
  versions: readonly BeforeVersion[];
  allergy: { allergy_status: string; allergy_note: string | null; allergen_ids: readonly string[] };
}

const slot = (v: BeforeVersion) => mealSlotIndex(v.valid_from, v.valid_from_meal);

/**
 * 依頼の「変更前」を選ぶ。分からないときは undefined（変更後だけを表示する）。
 *  - 承認待ち: 依頼の開始より前から有効な、一番新しい版（アレルギーは、現在の内容）
 *  - 承認済み（基本食箋）: 依頼から作られた版の、ひとつ前の版
 *  - 否認・取り下げ・承認済みのアレルギー: 復元できないので、なし
 */
export function pickRequestBefore(req: BeforeRequest, resident: BeforeResident | undefined): RequestBefore | undefined {
  if (!resident) return undefined;

  if (req.kind === "allergy_change") {
    if (req.status !== "pending") return undefined;
    const a = resident.allergy;
    return { allergy: { status: a.allergy_status, allergen_ids: a.allergen_ids, note: a.allergy_note } };
  }
  if (req.kind !== "diet_change" && req.kind !== "temporary_change") return undefined;

  const sorted = [...resident.versions].sort((a, b) => slot(b) - slot(a));

  if (req.status === "pending") {
    if (!req.start_date || !req.start_meal) return undefined;
    const start = mealSlotIndex(req.start_date, req.start_meal);
    const prev = sorted.find((v) => slot(v) < start);
    return prev ? { profile: prev } : undefined;
  }
  if (req.status === "approved" && req.kind === "diet_change") {
    const i = sorted.findIndex((v) => v.request_id === req.id);
    const prev = i >= 0 ? sorted[i + 1] : undefined;
    return prev ? { profile: prev } : undefined;
  }
  return undefined;
}
