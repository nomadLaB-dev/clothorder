import { describe, expect, it } from "vitest";
import { MASTERS, findMaster, parseGrams, parseMasterForm, parseWaterMl } from "./config";

function form(entries: Array<[string, string]>): FormData {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
}

describe("findMaster", () => {
  it("アレルゲンのマスタがある（自由記述のメモにしない）", () => {
    expect(findMaster("allergens")?.title).toBe("アレルゲン");
  });

  it("アレルゲンの国の区分は、選択式で、3 つの値だけを受け付ける（初期値は、施設で追加）", () => {
    const def = findMaster("allergens")!;
    const category = def.fields.find((f) => f.name === "category");
    expect(category?.type).toBe("select");
    expect(category?.options?.[0].value).toBe("custom");
    expect(category?.options?.map((o) => o.value).sort()).toEqual(["custom", "mandatory", "recommended"]);
    for (const v of ["mandatory", "recommended", "custom"]) {
      const r = parseMasterForm(def, form([["name", "テスト品目"], ["category", v]]), "create");
      expect(r.ok && r.value.category).toBe(v);
    }
    const update = parseMasterForm(def, form([["name", "テスト品目"], ["category", "mandatory"]]), "update");
    expect(update.ok && update.value.category).toBe("mandatory");
  });

  it("アレルゲンの国の区分に、選択肢にない値や、空は送れない", () => {
    const def = findMaster("allergens")!;
    expect(parseMasterForm(def, form([["name", "テスト品目"], ["category", "other"]]), "create").ok).toBe(false);
    expect(parseMasterForm(def, form([["name", "テスト品目"]]), "update").ok).toBe(false);
  });

  it("定義にあるテーブルだけを返す", () => {
    expect(findMaster("cooking_types")?.title).toBe("主食の炊き方");
    expect(findMaster("profiles")).toBeUndefined();
    expect(findMaster("app_settings")).toBeUndefined();
    expect(findMaster(undefined)).toBeUndefined();
  });

  it("id など、画面から指定させない列を、定義に含めない", () => {
    for (const def of MASTERS) {
      for (const f of def.fields) {
        expect(["id", "created_at", "updated_at"]).not.toContain(f.name);
      }
    }
  });
});

describe("parseMasterForm", () => {
  const cooking = findMaster("cooking_types")!;

  it("新規作成: 全項目を読み取る", () => {
    const r = parseMasterForm(
      cooking,
      form([["name", " 全粥 "], ["card_label", "全粥"], ["color", "#ffee00"], ["is_rice", "on"], ["sort_order", "35"]]),
      "create",
    );
    expect(r).toEqual({
      ok: true,
      value: { name: "全粥", card_label: "全粥", color: "#FFEE00", is_rice: true, sort_order: 35 },
    });
  });

  it("新規作成: チェックなしなら is_rice は false", () => {
    const r = parseMasterForm(cooking, form([["name", "パン"], ["card_label", "パン"]]), "create");
    expect(r.ok && r.value.is_rice).toBe(false);
  });

  it("更新: 作成時だけの項目（is_rice）は、読み取らない", () => {
    const r = parseMasterForm(cooking, form([["name", "普通"], ["card_label", "普通"], ["is_rice", "on"]]), "update");
    expect(r.ok && "is_rice" in r.value).toBe(false);
  });

  it("必須の文字が空ならエラー", () => {
    const r = parseMasterForm(cooking, form([["name", "  "], ["card_label", "x"]]), "create");
    expect(r).toEqual({ ok: false, error: "「名称」を入力してください。" });
  });

  it("色は、#RRGGBB だけ", () => {
    const r = parseMasterForm(cooking, form([["name", "a"], ["card_label", "a"], ["color", "red"]]), "create");
    expect(r.ok).toBe(false);
  });

  it("並び順は、整数だけ（空欄は、送らない）", () => {
    expect(parseMasterForm(cooking, form([["name", "a"], ["card_label", "a"], ["sort_order", "1.5"]]), "create").ok).toBe(false);
    const r = parseMasterForm(cooking, form([["name", "a"], ["card_label", "a"], ["sort_order", ""]]), "create");
    expect(r.ok && "sort_order" in r.value).toBe(false);
  });

  it("量の食札の略称は、空欄を許す（普通）", () => {
    const portion = findMaster("portion_sizes")!;
    const r = parseMasterForm(portion, form([["name", "普通"], ["card_label", ""]]), "create");
    expect(r).toEqual({ ok: true, value: { name: "普通", card_label: "" } });
  });
});

describe("parseGrams", () => {
  it("数値を、小数第 1 位に丸める", () => {
    expect(parseGrams("160")).toBe(160);
    expect(parseGrams("162.55")).toBe(162.6);
  });

  it("空欄は null（未入力）", () => {
    expect(parseGrams("")).toBeNull();
    expect(parseGrams("  ")).toBeNull();
    expect(parseGrams(null)).toBeNull();
  });

  it("0 以下・大きすぎる・数値でないものは invalid", () => {
    expect(parseGrams("0")).toBe("invalid");
    expect(parseGrams("-5")).toBe("invalid");
    expect(parseGrams("2001")).toBe("invalid");
    expect(parseGrams("abc")).toBe("invalid");
  });
});

describe("parseWaterMl", () => {
  it("数値を、小数第 1 位に丸める", () => {
    expect(parseWaterMl("190")).toBe(190);
    expect(parseWaterMl("380.46")).toBe(380.5);
  });

  it("空欄は null（未設定）", () => {
    expect(parseWaterMl("")).toBeNull();
    expect(parseWaterMl("  ")).toBeNull();
    expect(parseWaterMl(null)).toBeNull();
  });

  it("0 以下・5000 超・丸めると 0 になる値・数値でないものは invalid", () => {
    expect(parseWaterMl("0")).toBe("invalid");
    expect(parseWaterMl("-5")).toBe("invalid");
    expect(parseWaterMl("0.04")).toBe("invalid");
    expect(parseWaterMl("5000.1")).toBe("invalid");
    expect(parseWaterMl("abc")).toBe("invalid");
  });

  it("5000 ちょうどは、受け付ける", () => {
    expect(parseWaterMl("5000")).toBe(5000);
  });
});
