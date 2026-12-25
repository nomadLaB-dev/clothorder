import {
  ALLERGY_STATUS_LABELS,
  describeProfile,
  isAllergyStatus,
  type MasterLookup,
  type ProfileLike,
} from "@/lib/diet/describe";
import { MEAL_SLOTS, type MealSlot } from "@/lib/diet/labels";
import { weekdaysToMask, maskToWeekdays, type SkipJson } from "@/lib/diet/skips";
import { describeSnackMask } from "@/lib/snack/resolve";
import type { RequestKind } from "./kinds";

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** 依頼の中身（基本食箋）を、画面表示用の ProfileLike にする */
function toProfileLike(raw: unknown): ProfileLike | null {
  if (!isObject(raw)) return null;
  const cooking = str(raw.staple_cooking_type_id);
  const side = str(raw.side_form_id);
  const soup = str(raw.soup_form_id);
  if (!cooking || !side || !soup) return null;

  const meals: Array<ProfileLike["meals"][number]> = [];
  if (isObject(raw.meals)) {
    for (const meal of MEAL_SLOTS) {
      const o = (raw.meals as Json)[meal];
      if (!isObject(o)) continue;
      meals.push({
        meal,
        staple_cooking_type_id: str(o.staple_cooking_type_id),
        staple_portion_size_id: str(o.staple_portion_size_id),
        side_form_id: str(o.side_form_id),
        soup_form_id: str(o.soup_form_id),
      });
    }
  }

  const skips: SkipJson[] = [];
  if (Array.isArray(raw.skips)) {
    for (const s of raw.skips) {
      if (!isObject(s) || !Array.isArray(s.weekdays)) continue;
      const meal = MEAL_SLOTS.find((m) => m === s.meal);
      const days = s.weekdays.filter((d): d is number => typeof d === "number");
      const mask = weekdaysToMask(days);
      if (meal && mask > 0) skips.push({ meal, weekdays: maskToWeekdays(mask) });
    }
  }

  return {
    staple_cooking_type_id: cooking,
    staple_portion_size_id: str(raw.staple_portion_size_id),
    side_form_id: side,
    soup_form_id: soup,
    card_note: str(raw.card_note),
    utensil_ids: strs(raw.utensil_ids),
    restriction_ids: strs(raw.restriction_ids),
    meals,
    skips,
  };
}

const MEAL_NAME: Record<MealSlot, string> = { asa: "朝", hiru: "昼", yoru: "夕" };

function describeProfileLines(raw: unknown, lookup: MasterLookup, opts: { snack?: boolean } = {}): string[] {
  const profile = toProfileLike(raw);
  if (!profile) return ["（食箋の内容を読み取れません）"];
  return describeProfileLikeLines(profile, lookup, opts);
}

/** 版（ProfileLike）を、行ごとの文字にする。変更前（現在の版）の表示にも使う */
export function describeProfileLikeLines(profile: ProfileLike, lookup: MasterLookup, opts: { snack?: boolean } = {}): string[] {
  const d = describeProfile(profile, lookup);
  const lines = [
    `主食: ${d.staple}`,
    `副食: ${d.side}`,
    `汁物: ${d.soup}`,
  ];
  // おやつは、基本食箋の一部ではない。入所の依頼だけが、最初のおやつの設定を持つ
  if (opts.snack !== undefined) lines.push(`おやつ: ${opts.snack ? "あり" : "なし"}`);
  if (d.utensils.length > 0) lines.push(`食具: ${d.utensils.join("・")}`);
  if (d.restrictions.length > 0) lines.push(`制限: ${d.restrictions.join("・")}`);
  if (d.cardNote) lines.push(`食札の特記: ${d.cardNote}`);
  for (const o of d.overrides) lines.push(`${MEAL_NAME[o.meal]}だけ違う: ${o.parts.join("、")}`);
  if (d.skips.length > 0) lines.push(`提供しない食事: ${d.skips.join("、")}`);
  return lines;
}

function describeAllergyLines(raw: unknown, lookup: MasterLookup): string[] {
  if (!isObject(raw) || !isAllergyStatus(raw.status)) return ["（アレルギーの内容を読み取れません）"];
  const status = raw.status;
  const names = strs(raw.allergen_ids).map((id) => lookup.allergen.get(id)?.name ?? "（不明）");
  const lines = [
    status === "present" ? `アレルギー: あり（${names.join("・")}）` : `アレルギー: ${ALLERGY_STATUS_LABELS[status]}`,
  ];
  const note = str(raw.note);
  if (status === "present" && note) lines.push(`補足: ${note}`);
  return lines;
}

/** 依頼の中身（承認すると、何が変わるか）を、行ごとの文字にする */
export function describeRequestPayload(kind: RequestKind, payload: unknown, lookup: MasterLookup): string[] {
  const p = isObject(payload) ? payload : {};
  switch (kind) {
    case "admission":
      return [
        ...describeProfileLines(p.profile, lookup, { snack: isObject(p.profile) && p.profile.snack === true }),
        ...describeAllergyLines(p.allergy, lookup),
      ];
    case "diet_change":
      return describeProfileLines(p.profile, lookup);
    case "allergy_change":
      return describeAllergyLines(p.allergy, lookup);
    case "temporary_change":
      // 期間中の食箋（基本食箋と同じ中身）
      return describeProfileLines(p.profile, lookup);
    case "snack_change": {
      // あり の曜日
      if (!Array.isArray(p.weekdays)) return ["（おやつの内容を読み取れません）"];
      const days = p.weekdays.filter((d): d is number => typeof d === "number");
      return [`おやつ: ${describeSnackMask(weekdaysToMask(days))}`];
    }
    case "cancellation":
    case "discharge":
    case "resume":
      return [];
  }
}

// ------------------------------------------------------------
// 変更前 → 変更後
// ------------------------------------------------------------
export interface DiffRow {
  label: string;
  /** null: その項目が、なかった */
  before: string | null;
  /** null: その項目が、なくなる */
  after: string | null;
  changed: boolean;
}

function splitLine(line: string): { label: string; value: string } {
  const i = line.indexOf(": ");
  return i < 0 ? { label: line, value: "" } : { label: line.slice(0, i), value: line.slice(i + 2) };
}

/** 「項目: 値」の行どうしを、項目名で突き合わせる。並びは、変更後の順（変更前にだけある項目は、末尾） */
export function diffRequestLines(before: readonly string[], after: readonly string[]): DiffRow[] {
  const b = new Map(before.map(splitLine).map((x) => [x.label, x.value]));
  const a = new Map(after.map(splitLine).map((x) => [x.label, x.value]));
  const labels = [...a.keys(), ...[...b.keys()].filter((l) => !a.has(l))];
  return labels.map((label) => {
    const bv = b.get(label) ?? null;
    const av = a.get(label) ?? null;
    return { label, before: bv, after: av, changed: bv !== av };
  });
}

/** 変更前に使う内容（承認待ち: 現在の食箋・アレルギー／承認済み: 直前の版） */
export interface RequestBefore {
  profile?: ProfileLike;
  allergy?: unknown;
}

/**
 * 変更前 → 変更後の行。変更前が分からない依頼や、前後を比べる意味のない種類は null（従来どおり、変更後だけを表示する）
 */
export function describeRequestChange(
  kind: RequestKind,
  payload: unknown,
  before: RequestBefore | undefined,
  lookup: MasterLookup,
): DiffRow[] | null {
  if (!before) return null;
  const p = isObject(payload) ? payload : {};
  if ((kind === "diet_change" || kind === "temporary_change") && before.profile && isObject(p.profile)) {
    return diffRequestLines(describeProfileLikeLines(before.profile, lookup), describeProfileLines(p.profile, lookup));
  }
  if (kind === "allergy_change" && before.allergy !== undefined) {
    return diffRequestLines(describeAllergyLines(before.allergy, lookup), describeAllergyLines(p.allergy, lookup));
  }
  return null;
}
