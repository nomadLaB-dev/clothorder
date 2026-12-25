import { describe, expect, it } from "vitest";
import { parseFacilityForm } from "./form";

const form = (entries: Array<[string, string]>) => {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
};

describe("parseFacilityForm", () => {
  it("3 つの名前を、前後の空白を除いて、受け取る", () => {
    expect(
      parseFacilityForm(form([["name", " サンプル施設 × サンプル厨房 "], ["facility_name", "サンプル施設"], ["kitchen_name", " サンプル厨房 "]])),
    ).toEqual({ ok: true, value: { name: "サンプル施設 × サンプル厨房", facility_name: "サンプル施設", kitchen_name: "サンプル厨房" } });
  });

  it("施設名・厨房名は、空にできる（空なら null）", () => {
    expect(parseFacilityForm(form([["name", "A"], ["facility_name", "  "]]))).toEqual({
      ok: true,
      value: { name: "A", facility_name: null, kitchen_name: null },
    });
  });

  it("表示名が空だと、エラー", () => {
    expect(parseFacilityForm(form([["name", "   "], ["facility_name", "x"]])).ok).toBe(false);
    expect(parseFacilityForm(form([])).ok).toBe(false);
  });

  it("100 文字を超えると、エラー（DB の上限と同じ）", () => {
    const long = "あ".repeat(101);
    expect(parseFacilityForm(form([["name", long]])).ok).toBe(false);
    expect(parseFacilityForm(form([["name", "A"], ["facility_name", long]])).ok).toBe(false);
    expect(parseFacilityForm(form([["name", "A"], ["kitchen_name", long]])).ok).toBe(false);
    expect(parseFacilityForm(form([["name", "あ".repeat(100)]])).ok).toBe(true);
  });
});
