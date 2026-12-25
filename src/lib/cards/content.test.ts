import { describe, expect, it } from "vitest";
import { buildCardContent, buildMealNote, cardKey, type CardLookup, type PlanRow } from "./content";

const lookup: CardLookup = {
  cooking: new Map([
    ["c-normal", { card_label: "普通", color: "#FFFFFF" }],
    ["c-soft", { card_label: "軟飯", color: "#BFDBFE" }],
    ["c-bread", { card_label: "パンのみ", color: "#E5E7EB" }],
  ]),
  portion: new Map([
    ["p-normal", { card_label: "" }],
    ["p-large", { card_label: "大" }],
  ]),
  side: new Map([
    ["s-normal", { card_label: "普通", color: "#FFFFFF" }],
    ["s-kizami", { card_label: "きざみ", color: "#BBF7D0" }],
  ]),
  soup: new Map([
    ["o-gu", { card_label: "普通", color: "#FFFFFF" }],
    ["o-none", { card_label: "具無し", color: "#FED7AA" }],
  ]),
};

const row = (meal: PlanRow["meal"], over: Partial<PlanRow> = {}): PlanRow => ({
  meal,
  cancelled: false,
  diet_profile_id: "dp1",
  staple_cooking_type_id: "c-soft",
  staple_portion_size_id: "p-large",
  side_form_id: "s-normal",
  soup_form_id: "o-gu",
  issue: null,
  ...over,
});

const day = (over: Partial<PlanRow> = {}) => [row("asa", over), row("hiru", over), row("yoru", over)];

const build = (rows: PlanRow[], extra: Partial<Parameters<typeof buildCardContent>[0]> = {}) =>
  buildCardContent({ name: "試験 花子", rows, cardNote: null, utensils: [], lookup, ...extra });

describe("buildCardContent", () => {
  it("食札と同じ書き方・色で、主食・副食・汁物を作る（汁物の「具あり」は「普通」）", () => {
    const b = build(day(), { cardNote: "全カレー「ルー」別皿", utensils: ["はし", "スプーン"] });
    expect(b?.content).toEqual({
      name: "試験 花子",
      staple: { label: "軟飯（大）", color: "#BFDBFE" },
      side: { label: "普通", color: "#FFFFFF" },
      soup: { label: "普通", color: "#FFFFFF" },
      note: "全カレー「ルー」別皿",
      utensils: ["はし", "スプーン"],
    });
    expect(b?.issue).toBeNull();
  });

  it("入所中でない日（行がない）は、札がない", () => {
    expect(build([])).toBeNull();
  });

  it("昼が基準。基準と違う食事は、特記事項に、書き添える", () => {
    const rows = [
      row("asa", { staple_cooking_type_id: "c-bread", staple_portion_size_id: null }),
      row("hiru"),
      row("yoru", { side_form_id: "s-kizami", soup_form_id: "o-none" }),
    ];
    const b = build(rows, { cardNote: "全カレー別皿" });
    expect(b?.content.staple.label).toBe("軟飯（大）");
    expect(b?.content.note).toBe("全カレー別皿 ／ 朝：パンのみ ／ 夕：副食 きざみ、汁物 具無し");
  });

  it("手入力の特記がなくても、食事ごとの違いだけが、特記になる", () => {
    const rows = [row("asa", { staple_cooking_type_id: "c-bread", staple_portion_size_id: null }), row("hiru"), row("yoru")];
    expect(build(rows)?.content.note).toBe("朝：パンのみ");
  });

  it("昼が欠食（期間の欠食・毎週の欠食）でも、昼が基準。欠食で、札の内容は、日によって変わらない", () => {
    const rows = [row("asa"), row("hiru", { cancelled: true }), row("yoru")];
    expect(build(rows)?.content).toEqual(build(day())?.content);
  });

  it("欠食の食事は、特記事項に、書き添えない（欠食の食事に、違う設定があっても）", () => {
    const rows = [row("asa", { cancelled: true, staple_cooking_type_id: "c-bread", staple_portion_size_id: null }), row("hiru"), row("yoru")];
    expect(build(rows)?.content.note).toBeNull();
  });

  it("夕から入所する日は、夕が基準", () => {
    const b = build([row("yoru", { side_form_id: "s-kizami" })]);
    expect(b?.content.side.label).toBe("きざみ");
    expect(b?.content.note).toBeNull();
  });

  it("食箋が不完全なときは、issue を返す", () => {
    const b = build(day({ issue: "no_profile", staple_cooking_type_id: null, staple_portion_size_id: null, side_form_id: null, soup_form_id: null, diet_profile_id: null }));
    expect(b?.issue).toBe("no_profile");
    expect(b?.content.staple.label).toBe("（未設定）");
  });

});

describe("buildMealNote", () => {
  it("3 食とも同じなら、書き添えはない", () => {
    expect(buildMealNote(day(), lookup)).toBeNull();
  });
});

describe("cardKey", () => {
  const base = build(day(), { utensils: ["はし"] })!.content;

  it("同じ内容なら、同じ文字列", () => {
    expect(cardKey(base)).toBe(cardKey(structuredClone(base)));
  });

  it("札に書く項目が変わると、違う文字列（刷り直しが必要）", () => {
    expect(cardKey({ ...base, name: "別の人" })).not.toBe(cardKey(base));
    expect(cardKey({ ...base, staple: { label: "粥", color: base.staple.color } })).not.toBe(cardKey(base));
    expect(cardKey({ ...base, staple: { ...base.staple, color: "#FFFFFF" } })).not.toBe(cardKey(base));
    expect(cardKey({ ...base, side: { ...base.side, label: "きざみ" } })).not.toBe(cardKey(base));
    expect(cardKey({ ...base, note: "朝：パン" })).not.toBe(cardKey(base));
    expect(cardKey({ ...base, utensils: ["はし", "スプーン"] })).not.toBe(cardKey(base));
  });

  it("null（特記なし）と、空文字は、同じ", () => {
    expect(cardKey({ ...base, note: null })).toBe(cardKey({ ...base, note: "" }));
  });
});
