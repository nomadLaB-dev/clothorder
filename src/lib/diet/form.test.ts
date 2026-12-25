import { describe, expect, it } from "vitest";
import { parseAllergyForm, parseDietProfileForm } from "./form";

function form(entries: Array<[string, string]>): FormData {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
}

const base: Array<[string, string]> = [
  ["staple_cooking_type_id", "ct1"],
  ["staple_portion_size_id", "ps1"],
  ["side_form_id", "sf1"],
  ["soup_form_id", "sp1"],
];

describe("parseDietProfileForm", () => {
  it("共通の食箋を読み取る", () => {
    const r = parseDietProfileForm(
      form([...base, ["card_note", "  全カレー別皿  "], ["utensil_ids", "u1"], ["utensil_ids", "u2"], ["restriction_ids", "r1"]]),
    );
    expect(r).toEqual({
      ok: true,
      value: {
        staple_cooking_type_id: "ct1",
        staple_portion_size_id: "ps1",
        side_form_id: "sf1",
        soup_form_id: "sp1",
        card_note: "全カレー別皿",
        utensil_ids: ["u1", "u2"],
        restriction_ids: ["r1"],
        meals: {},
        skips: [],
      },
    });
  });

  it("提供しない食事: 毎日・曜日指定を読み取る（食事ごとに 1 つ。曜日は小さい順で、重複なし）", () => {
    const r = parseDietProfileForm(
      form([
        ...base,
        ["skip_asa", "daily"],
        ["skip_hiru", "weekdays"],
        ["skip_hiru_days", "5"],
        ["skip_hiru_days", "2"],
        ["skip_hiru_days", "2"],
        ["skip_yoru", ""],
      ]),
    );
    expect(r.ok && r.value.skips).toEqual([
      { meal: "asa", weekdays: [1, 2, 3, 4, 5, 6, 7] },
      { meal: "hiru", weekdays: [2, 5] },
    ]);
  });

  it("曜日を指定するのに、曜日が 1 つも選ばれていなければ、エラー", () => {
    const r = parseDietProfileForm(form([...base, ["skip_hiru", "weekdays"]]));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("昼");
  });

  it("範囲外・数字でない曜日は、無視する（選べるのは 1〜7 だけ）", () => {
    const r = parseDietProfileForm(
      form([...base, ["skip_yoru", "weekdays"], ["skip_yoru_days", "0"], ["skip_yoru_days", "8"], ["skip_yoru_days", "月"], ["skip_yoru_days", "3"]]),
    );
    expect(r.ok && r.value.skips).toEqual([{ meal: "yoru", weekdays: [3] }]);
  });

  it("曜日が全部あっても、「指定なし」でも、提供しないにはならない（モードが空なら、無視）", () => {
    const r = parseDietProfileForm(form([...base, ["skip_asa", ""], ["skip_asa_days", "1"]]));
    expect(r.ok && r.value.skips).toEqual([]);
  });

  it("量が空なら null（米を使わない主食）", () => {
    const r = parseDietProfileForm(form([["staple_cooking_type_id", "ct9"], ["staple_portion_size_id", ""], ["side_form_id", "sf1"], ["soup_form_id", "sp1"]]));
    expect(r.ok && r.value.staple_portion_size_id).toBeNull();
    expect(r.ok && r.value.card_note).toBeNull();
  });

  it("必須項目がないとエラー", () => {
    expect(parseDietProfileForm(form([["side_form_id", "sf1"], ["soup_form_id", "sp1"]]))).toEqual({
      ok: false,
      error: "主食の炊き方を選んでください。",
    });
    expect(parseDietProfileForm(form([["staple_cooking_type_id", "ct1"], ["soup_form_id", "sp1"]])).ok).toBe(false);
    expect(parseDietProfileForm(form([["staple_cooking_type_id", "ct1"], ["side_form_id", "sf1"]])).ok).toBe(false);
  });

  it("食事ごとの上書きは、入力があった食事だけ", () => {
    const r = parseDietProfileForm(
      form([
        ...base,
        ["meal_asa_staple_cooking_type_id", "ct-bread"],
        ["meal_hiru_staple_portion_size_id", "ps-large"],
        ["meal_yoru_side_form_id", ""],
      ]),
    );
    expect(r.ok && r.value.meals).toEqual({
      asa: { staple_cooking_type_id: "ct-bread" },
      hiru: { staple_portion_size_id: "ps-large" },
    });
  });

  it("上書きが空の食事は、含めない", () => {
    const r = parseDietProfileForm(form([...base, ["meal_asa_side_form_id", ""]]));
    expect(r.ok && r.value.meals).toEqual({});
  });
});

describe("parseAllergyForm（人に付く情報。安全のため、厳密に）", () => {
  it("確認状況が未入力だと、エラー（未入力のまま、登録させない）", () => {
    const r = parseAllergyForm(form([]));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("アレルギーの確認状況");
  });

  it("未知の値は、エラー", () => {
    expect(parseAllergyForm(form([["allergy_status", "maybe"]])).ok).toBe(false);
  });

  it("「あり」で、アレルゲンがないと、エラー", () => {
    const r = parseAllergyForm(form([["allergy_status", "present"]]));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("アレルゲンを 1 つ以上");
  });

  it("「あり」なら、アレルゲンと補足を読み取る", () => {
    const r = parseAllergyForm(
      form([["allergy_status", "present"], ["allergen_ids", "a1"], ["allergen_ids", "a2"], ["allergy_note", " 加熱すれば可 "]]),
    );
    expect(r).toEqual({
      ok: true,
      value: { status: "present", allergen_ids: ["a1", "a2"], note: "加熱すれば可" },
    });
  });

  it("「なし」「未確認」では、チェックが残っていても、アレルゲンを送らない", () => {
    for (const status of ["none", "unconfirmed"] as const) {
      const r = parseAllergyForm(form([["allergy_status", status], ["allergen_ids", "a1"], ["allergy_note", "x"]]));
      expect(r).toEqual({ ok: true, value: { status, allergen_ids: [], note: null } });
    }
  });
});
