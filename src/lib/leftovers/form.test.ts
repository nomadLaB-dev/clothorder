import { describe, expect, it } from "vitest";
import { parseLeftoverForm, parseUseForm } from "./form";

const ID = "11111111-1111-4111-8111-111111111111";
const RID = "22222222-2222-4222-8222-222222222222";

function form(entries: Array<[string, string]>): FormData {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
}

const base: Array<[string, string]> = [["name", "白がゆ"], ["quantity", "3"], ["expires_on", "2026-12-20"], ["allergy_status", "none"]];

describe("parseLeftoverForm", () => {
  it("登録内容を読み取る", () => {
    const r = parseLeftoverForm(form([...base, ["reason", "cancellation"], ["note", " 冷蔵 "]]));
    expect(r).toEqual({
      ok: true,
      value: {
        name: "白がゆ",
        quantity: 3,
        expires_on: "2026-12-20",
        reason: "cancellation",
        note: "冷蔵",
        allergy: { status: "none", allergen_ids: [] },
      },
    });
  });

  it("理由が未知・空なら、「その他」", () => {
    const r = parseLeftoverForm(form([...base, ["reason", "hack"]]));
    expect(r.ok && r.value.reason).toBe("other");
  });

  it("商品名・数量・賞味期限が、不正だとエラー", () => {
    expect(parseLeftoverForm(form(base.map(([k, v]) => (k === "name" ? [k, "  "] : [k, v])))).ok).toBe(false);
    expect(parseLeftoverForm(form(base.map(([k, v]) => (k === "quantity" ? [k, "0"] : [k, v])))).ok).toBe(false);
    expect(parseLeftoverForm(form(base.map(([k, v]) => (k === "quantity" ? [k, "1.5"] : [k, v])))).ok).toBe(false);
    expect(parseLeftoverForm(form(base.map(([k, v]) => (k === "expires_on" ? [k, ""] : [k, v])))).ok).toBe(false);
    expect(parseLeftoverForm(form(base.map(([k, v]) => (k === "expires_on" ? [k, "2026-02-30"] : [k, v])))).ok).toBe(false);
  });

  it("【安全】アレルギーの確認状況が未入力だと、エラー", () => {
    const r = parseLeftoverForm(form(base.filter(([k]) => k !== "allergy_status")));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("アレルギーの確認状況");
  });

  it("【安全】「あり」でアレルゲンがないと、エラー。あれば、読み取る", () => {
    const without = base.filter(([k]) => k !== "allergy_status");
    expect(parseLeftoverForm(form([...without, ["allergy_status", "present"]])).ok).toBe(false);
    const r = parseLeftoverForm(form([...without, ["allergy_status", "present"], ["allergen_ids", "a1"], ["allergen_ids", "a2"]]));
    expect(r.ok && r.value.allergy).toEqual({ status: "present", allergen_ids: ["a1", "a2"] });
  });

  it("「未確認」も、明示すれば、登録できる", () => {
    const r = parseLeftoverForm(form([...base.filter(([k]) => k !== "allergy_status"), ["allergy_status", "unconfirmed"]]));
    expect(r.ok && r.value.allergy.status).toBe("unconfirmed");
  });
});

describe("parseUseForm", () => {
  it("誰に・何食を、読み取る（数量の初期値は 1）", () => {
    expect(parseUseForm(form([["leftover_id", ID], ["resident_id", RID], ["note", " 昼食の代わり "]]))).toEqual({
      ok: true,
      value: { leftover_id: ID, resident_id: RID, quantity: 1, note: "昼食の代わり" },
    });
    const r = parseUseForm(form([["leftover_id", ID], ["resident_id", RID], ["quantity", "3"]]));
    expect(r.ok && r.value.quantity).toBe(3);
  });

  it("利用者を選んでいないと、エラー", () => {
    const r = parseUseForm(form([["leftover_id", ID], ["resident_id", ""]]));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("利用者を選んでください");
  });

  it("数量が不正だと、エラー", () => {
    expect(parseUseForm(form([["leftover_id", ID], ["resident_id", RID], ["quantity", "0"]])).ok).toBe(false);
    expect(parseUseForm(form([["leftover_id", ID], ["resident_id", RID], ["quantity", "x"]])).ok).toBe(false);
  });

  it("余りの ID が不正だと、エラー", () => {
    expect(parseUseForm(form([["leftover_id", "nope"], ["resident_id", RID]])).ok).toBe(false);
  });
});
