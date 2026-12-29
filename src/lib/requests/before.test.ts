import { describe, expect, it } from "vitest";
import { pickRequestBefore, type BeforeVersion } from "./before";

const v = (
  id: string,
  valid_from: string,
  request_id: string | null = null,
  created_at = "2026-01-01T00:00:00+00:00",
): BeforeVersion => ({
  id,
  valid_from,
  valid_from_meal: "asa",
  created_at,
  request_id,
  staple_cooking_type_id: "c",
  staple_portion_size_id: null,
  side_form_id: "s",
  soup_form_id: "o",
  card_note: null,
  utensil_ids: [],
  restriction_ids: [],
  meals: [],
});
const resident = {
  versions: [v("v1", "2026-01-01"), v("v2", "2026-12-20", "r-ok")],
  allergy: { allergy_status: "none", allergy_note: null, allergen_ids: [] },
};
const req = (o: object) => ({ id: "r", kind: "diet_change", status: "pending", start_date: "2026-12-25", start_meal: "asa" as const, ...o });

describe("pickRequestBefore", () => {
  it("承認待ち: 開始の時点で有効な、一番新しい版", () => {
    expect((pickRequestBefore(req({}), resident)?.profile as BeforeVersion).id).toBe("v2");
    expect((pickRequestBefore(req({ start_date: "2026-12-19" }), resident)?.profile as BeforeVersion).id).toBe("v1");
    // 同じ開始の版があれば、その版が訂正される
    expect((pickRequestBefore(req({ start_date: "2026-12-20" }), resident)?.profile as BeforeVersion).id).toBe("v2");
  });
  it("承認済みの訂正: 変更前は、訂正された版", () => {
    const corrected = {
      ...resident,
      versions: [...resident.versions, v("v2-fixed", "2026-12-20", "r-fix", "2026-01-02T00:00:00+00:00")],
    };
    const before = (id: string) =>
      (pickRequestBefore(req({ id, status: "approved" }), corrected)?.profile as BeforeVersion).id;
    expect(before("r-fix")).toBe("v2");
    expect(before("r-ok")).toBe("v1");
  });
  it("承認済み: 依頼から作られた版の、ひとつ前", () => {
    expect((pickRequestBefore(req({ id: "r-ok", status: "approved" }), resident)?.profile as BeforeVersion).id).toBe("v1");
  });
  it("最初の版・見つからない・否認は、なし", () => {
    expect(pickRequestBefore(req({ start_date: "2025-12-31" }), resident)).toBeUndefined();
    expect(pickRequestBefore(req({ status: "approved" }), resident)).toBeUndefined();
    expect(pickRequestBefore(req({ status: "rejected" }), resident)).toBeUndefined();
  });
  it("アレルギー: 承認待ちだけ、現在の内容", () => {
    expect(pickRequestBefore(req({ kind: "allergy_change" }), resident)?.allergy).toEqual({ status: "none", allergen_ids: [], note: null });
    expect(pickRequestBefore(req({ kind: "allergy_change", status: "approved" }), resident)).toBeUndefined();
  });
});
