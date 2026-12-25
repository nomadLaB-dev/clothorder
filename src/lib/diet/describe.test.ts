import { describe, expect, it } from "vitest";
import {
  ALLERGY_STATUS_LABELS,
  describeAllergy,
  describeProfile,
  isAllergyStatus,
  toMap,
  type AllergyLike,
  type MasterLookup,
  type ProfileLike,
} from "./describe";

const lookup: MasterLookup = {
  cooking: toMap([
    { id: "c-normal", name: "普通", card_label: "普通", color: "#FFFFFF", is_rice: true },
    { id: "c-soft", name: "軟飯", card_label: "軟飯", color: "#BFDBFE", is_rice: true },
    { id: "c-bread", name: "パンのみ", card_label: "パンのみ", color: "#E5E7EB", is_rice: false },
  ]),
  portion: toMap([
    { id: "p-small", name: "少なめ", card_label: "小" },
    { id: "p-normal", name: "普通", card_label: "" },
    { id: "p-large", name: "大盛り", card_label: "大" },
  ]),
  side: toMap([
    { id: "s-normal", name: "普通" },
    { id: "s-kizami", name: "きざみ" },
  ]),
  soup: toMap([
    { id: "o-gu", name: "具あり" },
    { id: "o-none", name: "具無し" },
  ]),
  utensil: toMap([
    { id: "u-hashi", name: "はし" },
    { id: "u-spoon", name: "スプーン" },
  ]),
  restriction: toMap([{ id: "r-fish", name: "魚禁" }]),
  allergen: toMap([
    { id: "a-egg", name: "卵" },
    { id: "a-milk", name: "乳" },
  ]),
};

const profile = (over: Partial<ProfileLike> = {}): ProfileLike => ({
  staple_cooking_type_id: "c-soft",
  staple_portion_size_id: "p-large",
  side_form_id: "s-normal",
  soup_form_id: "o-gu",
  card_note: "全カレー「ルー」別皿",
  utensil_ids: ["u-hashi", "u-spoon"],
  restriction_ids: ["r-fish"],
  meals: [],
  ...over,
});

describe("describeProfile", () => {
  it("共通の食箋を、食札と同じ書き方にする", () => {
    const d = describeProfile(profile(), lookup);
    expect(d.staple).toBe("軟飯（大）");
    expect(d.stapleColor).toBe("#BFDBFE");
    expect(d.side).toBe("普通");
    expect(d.soup).toBe("具あり");
    expect(d.utensils).toEqual(["はし", "スプーン"]);
    expect(d.restrictions).toEqual(["魚禁"]);
    expect(d.cardNote).toBe("全カレー「ルー」別皿");
    expect(d.overrides).toEqual([]);
  });

  it("量が普通なら括弧なし、米を使わない主食は量なし", () => {
    expect(describeProfile(profile({ staple_cooking_type_id: "c-normal", staple_portion_size_id: "p-normal" }), lookup).staple).toBe("普通");
    expect(describeProfile(profile({ staple_cooking_type_id: "c-bread", staple_portion_size_id: null }), lookup).staple).toBe("パンのみ");
  });

  it("食事ごとの上書きを、朝・昼・夕の順に、違う部分だけ説明する", () => {
    const d = describeProfile(
      profile({
        meals: [
          { meal: "yoru", staple_cooking_type_id: null, staple_portion_size_id: null, side_form_id: "s-kizami", soup_form_id: "o-none" },
          { meal: "asa", staple_cooking_type_id: "c-bread", staple_portion_size_id: null, side_form_id: null, soup_form_id: null },
          { meal: "hiru", staple_cooking_type_id: null, staple_portion_size_id: "p-small", side_form_id: null, soup_form_id: null },
        ],
      }),
      lookup,
    );
    expect(d.overrides).toEqual([
      { meal: "asa", parts: ["主食 パンのみ"] },
      { meal: "hiru", parts: ["主食の量 少なめ"] },
      { meal: "yoru", parts: ["副食 きざみ", "汁物 具無し"] },
    ]);
  });

  it("マスタが見つからないときは「（不明）」", () => {
    const d = describeProfile(profile({ staple_cooking_type_id: "x", side_form_id: "y", utensil_ids: ["z"] }), lookup);
    expect(d.staple).toBe("（不明）");
    expect(d.side).toBe("（不明）");
    expect(d.utensils).toEqual(["（不明）"]);
  });
});

describe("isAllergyStatus", () => {
  it("3 つの状態だけを受け付ける", () => {
    expect(isAllergyStatus("unconfirmed")).toBe(true);
    expect(isAllergyStatus("none")).toBe(true);
    expect(isAllergyStatus("present")).toBe(true);
    expect(isAllergyStatus("")).toBe(false);
    expect(isAllergyStatus(undefined)).toBe(false);
    expect(isAllergyStatus("unknown")).toBe(false);
  });
});

describe("describeAllergy（アレルギーは、人に付く情報）", () => {
  const allergy = (over: Partial<AllergyLike> = {}): AllergyLike => ({
    allergy_status: "present",
    allergen_ids: ["a-egg", "a-milk"],
    allergy_note: "加熱すれば可",
    ...over,
  });

  it("あり: アレルゲンと補足", () => {
    expect(describeAllergy(allergy(), lookup)).toEqual({
      status: "present",
      names: ["卵", "乳"],
      note: "加熱すれば可",
    });
  });

  it("「なし」と「未確認」は区別する", () => {
    const none = describeAllergy(allergy({ allergy_status: "none", allergen_ids: [], allergy_note: null }), lookup);
    const unconfirmed = describeAllergy(
      allergy({ allergy_status: "unconfirmed", allergen_ids: [], allergy_note: null }),
      lookup,
    );
    expect(none.status).toBe("none");
    expect(unconfirmed.status).toBe("unconfirmed");
    expect(ALLERGY_STATUS_LABELS.none).toBe("なし");
    expect(ALLERGY_STATUS_LABELS.unconfirmed).toBe("未確認");
  });

  it("アレルゲンのマスタが見つからないときは「（不明）」（見落とさない）", () => {
    expect(describeAllergy(allergy({ allergen_ids: ["a-unknown"] }), lookup).names).toEqual(["（不明）"]);
  });

  it("基本食箋の説明には、アレルギーが含まれない（食箋が変わっても、アレルギーは別に保たれる）", () => {
    expect(Object.keys(describeProfile(profile(), lookup))).not.toContain("allergy");
  });
});

describe("describeProfile（提供しない食事）", () => {
  it("提供しない食事を、食事順に、「朝（毎日）」「昼（火曜）」で出す。なければ、空", () => {
    const base = profile();
    expect(describeProfile(base, lookup).skips).toEqual([]);
    const withSkips = {
      ...base,
      skips: [
        { meal: "hiru" as const, weekdays: [2] },
        { meal: "asa" as const, weekdays: [1, 2, 3, 4, 5, 6, 7] },
      ],
    };
    expect(describeProfile(withSkips, lookup).skips).toEqual(["朝（毎日）", "昼（火曜）"]);
  });
});

