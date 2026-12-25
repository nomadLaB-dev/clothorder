import { describe, expect, it } from "vitest";
import { parseStaffForm } from "./form";

const form = (entries: Array<[string, string]>) => {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
};

describe("parseStaffForm", () => {
  it("名前の前後の空白を除く。並び順が空なら 0", () => {
    expect(parseStaffForm(form([["name", "  看護師 A "]]))).toEqual({ ok: true, value: { name: "看護師 A", sort_order: 0 } });
  });

  it("並び順を、整数で受け取る", () => {
    expect(parseStaffForm(form([["name", "A"], ["sort_order", "20"]]))).toEqual({ ok: true, value: { name: "A", sort_order: 20 } });
  });

  it("名前が空・長すぎる場合は、エラー", () => {
    expect(parseStaffForm(form([["name", "   "]])).ok).toBe(false);
    expect(parseStaffForm(form([["name", "あ".repeat(51)]])).ok).toBe(false);
    expect(parseStaffForm(form([])).ok).toBe(false);
  });

  it("並び順が、整数でない・範囲外ならエラー", () => {
    for (const bad of ["1.5", "-1", "abc", "10000"]) {
      expect(parseStaffForm(form([["name", "A"], ["sort_order", bad]])).ok).toBe(false);
    }
  });
});
