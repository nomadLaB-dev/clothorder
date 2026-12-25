import { MEAL_LABELS, stapleLabel, type MealSlot } from "@/lib/diet/labels";

/** DB の meal_plan() の 1 行（1 人・1 日・1 食事） */
export interface PlanRow {
  meal: MealSlot;
  cancelled: boolean;
  diet_profile_id: string | null;
  staple_cooking_type_id: string | null;
  staple_portion_size_id: string | null;
  side_form_id: string | null;
  soup_form_id: string | null;
  issue: string | null;
}

export interface CardLookup {
  cooking: ReadonlyMap<string, { card_label: string; color: string }>;
  portion: ReadonlyMap<string, { card_label: string }>;
  side: ReadonlyMap<string, { card_label: string; color: string }>;
  soup: ReadonlyMap<string, { card_label: string; color: string }>;
}

export interface CardCell {
  label: string;
  /** 食札の色（#RRGGBB） */
  color: string;
}

/** 食札に書く内容。氏名の「様」は、札の表示で付ける。 */
export interface CardContent {
  name: string;
  staple: CardCell;
  side: CardCell;
  soup: CardCell;
  /** 特記事項（赤字）: 手入力の特記 + 食事ごとの違い（例: 「朝：パンのみ」） */
  note: string | null;
  utensils: string[];
}

const UNSET: CardCell = { label: "（未設定）", color: "#FFFFFF" };

const REFERENCE_ORDER: readonly MealSlot[] = ["hiru", "asa", "yoru"];

/**
 * 札の基準にする食事: 昼 → 朝 → 夕 の順で、その日に入所中の食事。
 * 欠食（期間の欠食・基本食箋の「提供しない食事」）かどうかは、見ない。
 * 札は使い回すので、欠食で基準の食事が変わって、札の内容が日によって変わらないようにする（刷り直しの誤判定を防ぐ）。
 */
export function pickReference(rows: readonly PlanRow[]): PlanRow | null {
  for (const meal of REFERENCE_ORDER) {
    const r = rows.find((x) => x.meal === meal);
    if (r) return r;
  }
  return null;
}

function stapleCell(row: PlanRow, lookup: CardLookup): CardCell {
  const c = row.staple_cooking_type_id ? lookup.cooking.get(row.staple_cooking_type_id) : undefined;
  if (!c) return UNSET;
  const p = row.staple_portion_size_id ? lookup.portion.get(row.staple_portion_size_id) : undefined;
  return { label: stapleLabel(c.card_label, p?.card_label), color: c.color };
}

function formCell(id: string | null, map: ReadonlyMap<string, { card_label: string; color: string }>): CardCell {
  const f = id ? map.get(id) : undefined;
  return f ? { label: f.card_label, color: f.color } : UNSET;
}

/**
 * 食事ごとに、基準の食事と違う部分があるとき、特記事項に書き添える文を作る。
 * 例: 「朝：パンのみ ／ 夕：副食 きざみ」。欠食の食事は、書かない。
 */
export function buildMealNote(rows: readonly PlanRow[], lookup: CardLookup): string | null {
  const ref = pickReference(rows);
  if (!ref) return null;

  const refStaple = stapleCell(ref, lookup).label;
  const refSide = formCell(ref.side_form_id, lookup.side).label;
  const refSoup = formCell(ref.soup_form_id, lookup.soup).label;

  const pieces: string[] = [];
  for (const meal of ["asa", "hiru", "yoru"] as const) {
    if (meal === ref.meal) continue;
    const row = rows.find((r) => r.meal === meal);
    if (!row || row.cancelled) continue;

    const parts: string[] = [];
    const staple = stapleCell(row, lookup).label;
    const side = formCell(row.side_form_id, lookup.side).label;
    const soup = formCell(row.soup_form_id, lookup.soup).label;
    if (staple !== refStaple) parts.push(staple);
    if (side !== refSide) parts.push(`副食 ${side}`);
    if (soup !== refSoup) parts.push(`汁物 ${soup}`);
    if (parts.length > 0) pieces.push(`${MEAL_LABELS[meal]}：${parts.join("、")}`);
  }
  return pieces.length > 0 ? pieces.join(" ／ ") : null;
}

export interface BuiltCard {
  content: CardContent;
  /** 食箋が不完全なとき（no_profile / no_portion / no_grams）。札は、作らない方がよい */
  issue: string | null;
}

/**
 * ある利用者の、ある 1 日の食箋（meal_plan の行）から、食札の内容を作る。
 * 入所中でない日（行がない）は、null。
 */
export function buildCardContent(input: {
  name: string;
  rows: readonly PlanRow[];
  /** 基本食箋の、手入力の特記事項 */
  cardNote: string | null;
  utensils: readonly string[];
  lookup: CardLookup;
}): BuiltCard | null {
  const ref = pickReference(input.rows);
  if (!ref) return null;

  const mealNote = buildMealNote(input.rows, input.lookup);
  const note = [input.cardNote?.trim() || null, mealNote].filter((x): x is string => Boolean(x)).join(" ／ ");

  return {
    content: {
      name: input.name,
      staple: stapleCell(ref, input.lookup),
      side: formCell(ref.side_form_id, input.lookup.side),
      soup: formCell(ref.soup_form_id, input.lookup.soup),
      note: note || null,
      utensils: [...input.utensils],
    },
    issue: ref.issue ?? input.rows.find((r) => r.issue)?.issue ?? null,
  };
}

/**
 * 内容の比較用の文字列。同じ内容なら、同じ文字列になる（キーの順番を、固定している）。
 * 「最後に刷った札」と、「これから使う札」が、同じかを調べるのに使う。
 */
export function cardKey(content: CardContent): string {
  return JSON.stringify([
    content.name,
    content.staple.label,
    content.staple.color,
    content.side.label,
    content.side.color,
    content.soup.label,
    content.soup.color,
    content.note ?? "",
    content.utensils,
  ]);
}
