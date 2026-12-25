import { describe, expect, it } from "vitest";
import { toMap, type MasterLookup } from "@/lib/diet/describe";
import { describeRequestChange, describeRequestPayload, diffRequestLines } from "./describe";

const lookup: MasterLookup = {
  cooking: toMap([
    { id: "c-normal", name: "普通", card_label: "普通", color: "#FFFFFF", is_rice: true },
    { id: "c-soft", name: "軟飯", card_label: "軟飯", color: "#BFDBFE", is_rice: true },
    { id: "c-bread", name: "パンのみ", card_label: "パンのみ", color: "#E5E7EB", is_rice: false },
  ]),
  portion: toMap([
    { id: "p-normal", name: "普通", card_label: "" },
    { id: "p-large", name: "大盛り", card_label: "大" },
  ]),
  side: toMap([{ id: "s-normal", name: "普通" }, { id: "s-kizami", name: "きざみ" }]),
  soup: toMap([{ id: "o-gu", name: "具あり" }, { id: "o-none", name: "具無し" }]),
  utensil: toMap([{ id: "u-hashi", name: "はし" }]),
  restriction: toMap([{ id: "r-fish", name: "魚禁" }]),
  allergen: toMap([{ id: "a-egg", name: "卵" }, { id: "a-milk", name: "乳" }]),
};

const profile = {
  staple_cooking_type_id: "c-soft",
  staple_portion_size_id: "p-large",
  side_form_id: "s-kizami",
  soup_form_id: "o-gu",
  card_note: "全カレー別皿",
  utensil_ids: ["u-hashi"],
  restriction_ids: ["r-fish"],
  meals: { asa: { staple_cooking_type_id: "c-bread" } },
};

describe("describeRequestPayload", () => {
  it("基本食箋の変更: 承認すると、何になるかを、食札と同じ書き方で示す", () => {
    expect(describeRequestPayload("diet_change", { profile }, lookup)).toEqual([
      "主食: 軟飯（大）",
      "副食: きざみ",
      "汁物: 具あり",
      "食具: はし",
      "制限: 魚禁",
      "食札の特記: 全カレー別皿",
      "朝だけ違う: 主食 パンのみ",
    ]);
  });

  it("アレルギーの変更: あり／なし／未確認を区別する", () => {
    expect(describeRequestPayload("allergy_change", { allergy: { status: "present", allergen_ids: ["a-egg", "a-milk"], note: "加熱すれば可" } }, lookup)).toEqual([
      "アレルギー: あり（卵・乳）",
      "補足: 加熱すれば可",
    ]);
    expect(describeRequestPayload("allergy_change", { allergy: { status: "none" } }, lookup)).toEqual(["アレルギー: なし"]);
    expect(describeRequestPayload("allergy_change", { allergy: { status: "unconfirmed" } }, lookup)).toEqual(["アレルギー: 未確認"]);
  });

  it("入所: 食箋とアレルギーの両方", () => {
    const lines = describeRequestPayload("admission", { profile: { ...profile, snack: true }, allergy: { status: "none" } }, lookup);
    expect(lines[0]).toBe("主食: 軟飯（大）");
    expect(lines).toContain("おやつ: あり"); // 入所の依頼だけが、最初のおやつの設定を持つ
    expect(lines[lines.length - 1]).toBe("アレルギー: なし");
    expect(describeRequestPayload("diet_change", { profile: { ...profile, snack: true } }, lookup)).not.toContain("おやつ: あり");
  });

  it("期間限定の変更: 期間中の食箋を、基本食箋と同じ行で説明する", () => {
    const lines = describeRequestPayload("temporary_change", { profile }, lookup);
    expect(lines).toEqual(describeRequestPayload("diet_change", { profile }, lookup));
    expect(lines[0]).toBe("主食: 軟飯（大）");
  });

  it("おやつの変更: あり の曜日を示す", () => {
    expect(describeRequestPayload("snack_change", { weekdays: [1, 2, 3, 4, 5, 6, 7] }, lookup)).toEqual(["おやつ: 毎日あり"]);
    expect(describeRequestPayload("snack_change", { weekdays: [2, 4] }, lookup)).toEqual(["おやつ: 火・木曜だけ あり"]);
    expect(describeRequestPayload("snack_change", { weekdays: [] }, lookup)).toEqual(["おやつ: なし"]);
  });

  it("欠食・退所・再開は、中身がない（期間だけ）", () => {
    for (const k of ["cancellation", "discharge", "resume"] as const) {
      expect(describeRequestPayload(k, {}, lookup)).toEqual([]);
    }
  });

  it("壊れた中身でも、例外にならず、読み取れないと示す（見落とさない）", () => {
    expect(describeRequestPayload("diet_change", null, lookup)).toEqual(["（食箋の内容を読み取れません）"]);
    expect(describeRequestPayload("allergy_change", { allergy: { status: "weird" } }, lookup)).toEqual(["（アレルギーの内容を読み取れません）"]);
    expect(describeRequestPayload("temporary_change", {}, lookup)).toEqual(["（食箋の内容を読み取れません）"]);
    expect(describeRequestPayload("snack_change", {}, lookup)).toEqual(["（おやつの内容を読み取れません）"]);
  });

  it("マスタに見つからないアレルゲンは「（不明）」", () => {
    expect(describeRequestPayload("allergy_change", { allergy: { status: "present", allergen_ids: ["a-x"] } }, lookup)).toEqual(["アレルギー: あり（（不明））"]);
  });
});

describe("describeRequestPayload（提供しない食事）", () => {
  it("基本食箋の依頼に、「提供しない食事」が入っていれば、1 行で出す", () => {
    const lines = describeRequestPayload(
      "diet_change",
      { profile: { ...profile, skips: [{ meal: "hiru", weekdays: [2] }, { meal: "asa", weekdays: [1, 2, 3, 4, 5, 6, 7] }] } },
      lookup,
    );
    expect(lines).toContain("提供しない食事: 朝（毎日）、昼（火曜）");
  });

  it("入っていなければ、その行は出ない。壊れた指定（範囲外の曜日など）は、無視する", () => {
    const none = describeRequestPayload("diet_change", { profile }, lookup);
    expect(none.some((l) => l.startsWith("提供しない食事"))).toBe(false);
    const broken = describeRequestPayload(
      "diet_change",
      { profile: { ...profile, skips: [{ meal: "asa", weekdays: [9] }, { meal: "midnight", weekdays: [1] }, "x"] } },
      lookup,
    );
    expect(broken.some((l) => l.startsWith("提供しない食事"))).toBe(false);
  });
});


describe("変更前 → 変更後", () => {
  const base = {
    staple_cooking_type_id: "c-normal",
    staple_portion_size_id: "p-normal",
    side_form_id: "s-normal",
    soup_form_id: "o-gu",
    card_note: null,
    utensil_ids: [] as string[],
    restriction_ids: [] as string[],
    meals: [],
  };

  it("炊き方が 普通 → 軟飯 に変わった行だけ、changed になる", () => {
    const rows = describeRequestChange(
      "diet_change",
      { profile: { ...base, staple_cooking_type_id: "c-soft" } },
      { profile: base },
      lookup,
    );
    expect(rows?.find((r) => r.label === "主食")).toEqual({ label: "主食", before: "普通", after: "軟飯", changed: true });
    expect(rows?.find((r) => r.label === "副食")?.changed).toBe(false);
  });

  it("項目が増える・なくなる: 片方が null", () => {
    expect(diffRequestLines(["主食: 普通", "食具: はし"], ["主食: 普通", "制限: 魚禁"])).toEqual([
      { label: "主食", before: "普通", after: "普通", changed: false },
      { label: "制限", before: null, after: "魚禁", changed: true },
      { label: "食具", before: "はし", after: null, changed: true },
    ]);
  });

  it("変更前がない・対象外の種類は null", () => {
    expect(describeRequestChange("diet_change", { profile: base }, undefined, lookup)).toBeNull();
    expect(describeRequestChange("discharge", {}, { profile: base }, lookup)).toBeNull();
  });

  it("アレルギーの変更", () => {
    const rows = describeRequestChange(
      "allergy_change",
      { allergy: { status: "present", allergen_ids: ["a-egg"] } },
      { allergy: { status: "none", allergen_ids: [] } },
      lookup,
    );
    expect(rows).toEqual([{ label: "アレルギー", before: "なし", after: "あり（卵）", changed: true }]);
  });
});
