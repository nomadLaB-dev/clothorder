import { describe, expect, it } from "vitest";
import { buildDaySummary, type CountRow, type MasterSets, type RiceRow } from "./summary";

const masters: MasterSets = {
  cookingTypes: [
    { id: "c-normal", name: "普通", card_label: "普通", color: "#FFFFFF", is_rice: true, sort_order: 10 },
    { id: "c-soft", name: "軟飯", card_label: "軟飯", color: "#BFDBFE", is_rice: true, sort_order: 20 },
    { id: "c-bread", name: "パンのみ", card_label: "パンのみ", color: "#E5E7EB", is_rice: false, sort_order: 60 },
  ],
  portionSizes: [
    { id: "p-small", name: "少なめ", card_label: "小", sort_order: 10 },
    { id: "p-normal", name: "普通", card_label: "", sort_order: 20 },
    { id: "p-large", name: "大盛り", card_label: "大", sort_order: 30 },
  ],
  sideForms: [
    { id: "s-normal", name: "普通", sort_order: 10 },
    { id: "s-ran", name: "乱", sort_order: 20 },
    { id: "s-kizami", name: "きざみ", sort_order: 30 },
    { id: "s-mixer", name: "ミキサー", sort_order: 40 },
  ],
  soupForms: [
    { id: "o-gu", name: "具あり", sort_order: 10 },
    { id: "o-none", name: "具無し", sort_order: 30 },
  ],
};

const row = (
  meal: CountRow["meal"],
  dimension: string,
  quantity: number,
  key_id: string | null = null,
  key2_id: string | null = null,
): CountRow => ({ meal, dimension, key_id, key2_id, quantity });

describe("buildDaySummary", () => {
  const counts: CountRow[] = [
    row("asa", "served", 17),
    row("asa", "cancelled", 1),
    row("asa", "cook", 18),
    row("asa", "issue", 2),
    // 主食: わざと、順番を入れ替えて渡す（マスタの並び順で出ること）
    row("asa", "staple", 3, "c-soft", "p-large"),
    row("asa", "staple", 10, "c-normal", "p-normal"),
    row("asa", "staple", 4, "c-soft", "p-normal"),
    row("asa", "staple", 1, "c-bread", null),
    row("asa", "side", 1, "s-mixer"),
    row("asa", "side", 12, "s-normal"),
    row("asa", "side", 4, "s-ran"),
    row("asa", "soup", 16, "o-gu"),
    row("asa", "soup", 1, "o-none"),
    row(null, "snack", 5),
  ];

  const rice: RiceRow[] = [
    // 軟飯は水が未設定（null）、普通は設定済み（検食の行の分も含む）
    { meal: "asa", cooking_type_id: "c-soft", servings: 7, grams: 1180, water_ml: null },
    { meal: "asa", cooking_type_id: "c-normal", servings: 10, grams: 1760, water_ml: 2090 },
  ];

  const day = buildDaySummary({ counts, rice, masters, gramsPerGo: 150 });

  it("提供食数・欠食・調理数（提供食数 + 1）・食箋が不完全な人を、そのまま使う", () => {
    expect(day.meals.asa).toMatchObject({ served: 17, cancelled: 1, cook: 18, issues: 2 });
  });

  it("主食は、マスタの並び順（炊き方 → 量）で、食札と同じ書き方にする", () => {
    expect(day.meals.asa.staples).toEqual([
      { label: "普通", color: "#FFFFFF", count: 10 },
      { label: "軟飯", color: "#BFDBFE", count: 4 },
      { label: "軟飯（大）", color: "#BFDBFE", count: 3 },
      { label: "パンのみ", color: "#E5E7EB", count: 1 },
    ]);
  });

  it("副食・汁物は、マスタの並び順（普通 → 乱 → きざみ → ミキサー）", () => {
    expect(day.meals.asa.sides).toEqual([
      { name: "普通", count: 12 },
      { name: "乱", count: 4 },
      { name: "ミキサー", count: 1 },
    ]);
    expect(day.meals.asa.soups).toEqual([
      { name: "具あり", count: 16 },
      { name: "具無し", count: 1 },
    ]);
  });

  it("炊飯量は、g が主。合は、参考（小数第 1 位）。", () => {
    expect(day.meals.asa.rice).toEqual([
      { cookingName: "普通", servings: 10, grams: 1760, go: 11.7, waterMl: 2090 },
      { cookingName: "軟飯", servings: 7, grams: 1180, go: 7.9, waterMl: null },
    ]);
  });

  it("水は、DB の合計をそのまま使う。未設定は 0 にせず null（足りない数を出さない）", () => {
    const [normal, soft] = day.meals.asa.rice;
    expect(normal.waterMl).toBe(2090);
    expect(soft.waterMl).toBeNull();
  });

  it("おやつは、1 日に 1 つの数", () => {
    expect(day.snack).toBe(5);
  });

  it("データのない食事は、0 と空の一覧になる（昼・夕）", () => {
    for (const meal of ["hiru", "yoru"] as const) {
      expect(day.meals[meal]).toEqual({
        meal,
        served: 0,
        cancelled: 0,
        cook: 0,
        issues: 0,
        staples: [],
        sides: [],
        soups: [],
        rice: [],
      });
    }
  });

  it("DB が返す数値が文字列でも（bigint）、数として扱う", () => {
    const d = buildDaySummary({
      counts: [{ meal: "asa", dimension: "served", key_id: null, key2_id: null, quantity: "5" as unknown as number }],
      rice: [],
      masters,
      gramsPerGo: 150,
    });
    expect(d.meals.asa.served).toBe(5);
  });

  it("マスタに見つからないものは「（不明）」と出す（見落とさない）", () => {
    const d = buildDaySummary({
      counts: [row("asa", "staple", 1, "c-unknown", null), row("asa", "side", 1, "s-unknown")],
      rice: [],
      masters,
      gramsPerGo: 150,
    });
    expect(d.meals.asa.staples[0].label).toBe("（不明）");
    expect(d.meals.asa.sides[0].name).toBe("（不明）");
  });

  it("1 合の重さが 0 以下でも、壊れない", () => {
    const d = buildDaySummary({ counts: [], rice, masters, gramsPerGo: 0 });
    expect(d.meals.asa.rice[0].go).toBe(0);
  });
});

describe("buildDaySummary（副食なし・汁なし）", () => {
  it("「なし」（提供しない扱いの形態）は、副食・汁物の集計の行に、載せない", () => {
    const withNone: MasterSets = {
      ...masters,
      sideForms: [...masters.sideForms, { id: "s-none", name: "副食なし", sort_order: 90, is_none: true }],
      soupForms: [...masters.soupForms, { id: "o-nashi", name: "汁なし", sort_order: 90, is_none: true }],
    };
    const day = buildDaySummary({
      counts: [
        row("asa", "served", 4),
        row("asa", "cook", 5),
        row("asa", "side", 3, "s-normal"),
        row("asa", "side", 1, "s-none"),
        row("asa", "soup", 2, "o-gu"),
        row("asa", "soup", 2, "o-nashi"),
      ],
      rice: [],
      masters: withNone,
      gramsPerGo: 150,
    });
    expect(day.meals.asa.sides.map((l) => l.name)).toEqual(["普通"]);
    expect(day.meals.asa.soups.map((l) => l.name)).toEqual(["具あり"]);
  });
});
