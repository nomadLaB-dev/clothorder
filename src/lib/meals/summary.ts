import { stapleLabel, type MealSlot, MEAL_SLOTS } from "@/lib/diet/labels";

/** DB の meal_counts() の 1 行 */
export interface CountRow {
  meal: MealSlot | null;
  dimension: string;
  key_id: string | null;
  key2_id: string | null;
  quantity: number;
}

/** DB の rice_requirements() の 1 行 */
export interface RiceRow {
  meal: MealSlot;
  cooking_type_id: string;
  servings: number;
  grams: number;
  /** 水の合計（ml）。合計に入る行に、水が未設定のものがあれば null */
  water_ml: number | null;
}

export interface MasterSets {
  cookingTypes: ReadonlyArray<{ id: string; name: string; card_label: string; color: string; is_rice: boolean; sort_order: number }>;
  portionSizes: ReadonlyArray<{ id: string; name: string; card_label: string; sort_order: number }>;
  sideForms: ReadonlyArray<{ id: string; name: string; sort_order: number; is_none?: boolean }>;
  soupForms: ReadonlyArray<{ id: string; name: string; sort_order: number; is_none?: boolean }>;
}

export interface StapleLine {
  label: string;
  color: string;
  count: number;
}
export interface FormLine {
  name: string;
  count: number;
}
export interface RiceLine {
  cookingName: string;
  servings: number;
  /** 炊飯前の米の重さ（g）。検食の行を含む。これが主 */
  grams: number;
  /** 合（参考）。小数第 1 位 */
  go: number;
  /** 炊く水の量（ml）。未設定の組が混ざるときは null（足りない数を出さない） */
  waterMl: number | null;
}

export interface MealSummary {
  meal: MealSlot;
  /** 提供食数（欠食を除く） */
  served: number;
  cancelled: number;
  /** 調理数 = 提供食数（検食の行を含む）。誰も食べない食事は 0 */
  cook: number;
  /** 食箋が不完全な人の数 */
  issues: number;
  staples: StapleLine[];
  sides: FormLine[];
  soups: FormLine[];
  rice: RiceLine[];
}

export interface DaySummary {
  meals: Record<MealSlot, MealSummary>;
  /** おやつ（1 日 1 回。人数） */
  snack: number;
}

function sum(rows: CountRow[], meal: MealSlot, dimension: string): number {
  return rows
    .filter((r) => r.meal === meal && r.dimension === dimension)
    .reduce((acc, r) => acc + Number(r.quantity), 0);
}

/**
 * DB の集計（meal_counts / rice_requirements）を、画面表示用にまとめる。
 * 並び順は、マスタの並び順（sort_order）。数は、表示のたびに計算し直さない（DB の結果をそのまま使う）。
 */
export function buildDaySummary(input: {
  counts: readonly CountRow[];
  rice: readonly RiceRow[];
  masters: MasterSets;
  gramsPerGo: number;
}): DaySummary {
  const { counts, rice, masters, gramsPerGo } = input;
  const rows = [...counts];

  const cooking = new Map(masters.cookingTypes.map((c) => [c.id, c]));
  const portion = new Map(masters.portionSizes.map((p) => [p.id, p]));

  const meals = {} as Record<MealSlot, MealSummary>;

  for (const meal of MEAL_SLOTS) {
    const staples = rows
      .filter((r) => r.meal === meal && r.dimension === "staple" && r.key_id)
      .map((r) => {
        const c = cooking.get(r.key_id!);
        const p = r.key2_id ? portion.get(r.key2_id) : undefined;
        return {
          sortKey: [c?.sort_order ?? 9999, p?.sort_order ?? 0] as const,
          line: {
            label: c ? stapleLabel(c.card_label, p?.card_label) : "（不明）",
            color: c?.color ?? "#FFFFFF",
            count: Number(r.quantity),
          },
        };
      })
      .sort((a, b) => a.sortKey[0] - b.sortKey[0] || a.sortKey[1] - b.sortKey[1])
      .map((x) => x.line);

    const forms = (dimension: "side" | "soup", set: ReadonlyArray<{ id: string; name: string; sort_order: number; is_none?: boolean }>) => {
      const byId = new Map(set.map((f) => [f.id, f]));
      return rows
        // 「なし」（副食なし・汁なし）は、提供しないので、集計の行に載せない
        .filter((r) => r.meal === meal && r.dimension === dimension && r.key_id && !byId.get(r.key_id)?.is_none)
        .map((r) => ({
          order: byId.get(r.key_id!)?.sort_order ?? 9999,
          line: { name: byId.get(r.key_id!)?.name ?? "（不明）", count: Number(r.quantity) },
        }))
        .sort((a, b) => a.order - b.order)
        .map((x) => x.line);
    };

    const riceLines = rice
      .filter((r) => r.meal === meal)
      .map((r) => ({
        order: cooking.get(r.cooking_type_id)?.sort_order ?? 9999,
        line: {
          cookingName: cooking.get(r.cooking_type_id)?.name ?? "（不明）",
          servings: Number(r.servings),
          grams: Number(r.grams),
          go: gramsPerGo > 0 ? Math.round((Number(r.grams) / gramsPerGo) * 10) / 10 : 0,
          // 水は、DB が合計を出す。未設定（null）は、0 にせず、そのまま null で渡す
          waterMl: r.water_ml === null || r.water_ml === undefined ? null : Number(r.water_ml),
        },
      }))
      .sort((a, b) => a.order - b.order)
      .map((x) => x.line);

    meals[meal] = {
      meal,
      served: sum(rows, meal, "served"),
      cancelled: sum(rows, meal, "cancelled"),
      cook: sum(rows, meal, "cook"),
      issues: sum(rows, meal, "issue"),
      staples,
      sides: forms("side", masters.sideForms),
      soups: forms("soup", masters.soupForms),
      rice: riceLines,
    };
  }

  const snack = rows.filter((r) => r.dimension === "snack").reduce((acc, r) => acc + Number(r.quantity), 0);
  return { meals, snack };
}
