import { describe, expect, it } from "vitest";
import { compareByExpiry, daysUntil, expiryLabel, expiryStatus } from "./status";

const TODAY = "2026-12-10";

describe("expiryStatus（賞味期限の状態）", () => {
  it("昨日が期限なら、期限切れ", () => {
    expect(expiryStatus("2026-12-09", TODAY)).toEqual({ status: "expired", days: -1 });
  });

  it("今日が期限なら、まだ間近（期限切れではない）", () => {
    expect(expiryStatus("2026-12-10", TODAY)).toEqual({ status: "soon", days: 0 });
  });

  it("7 日以内は、間近。8 日以上先は、正常", () => {
    expect(expiryStatus("2026-12-17", TODAY).status).toBe("soon");
    expect(expiryStatus("2026-12-18", TODAY).status).toBe("ok");
  });

  it("月・年をまたぐ", () => {
    expect(daysUntil("2027-01-02", "2026-12-30")).toBe(3);
    expect(daysUntil("2026-12-30", "2027-01-02")).toBe(-3);
  });
});

describe("expiryLabel", () => {
  it("期限切れ・今日まで・明日まで・あと N 日", () => {
    expect(expiryLabel("2026-12-07", TODAY)).toBe("期限切れ（3 日前）");
    expect(expiryLabel("2026-12-10", TODAY)).toBe("今日まで");
    expect(expiryLabel("2026-12-11", TODAY)).toBe("明日まで");
    expect(expiryLabel("2026-12-15", TODAY)).toBe("あと 5 日");
  });
});

describe("compareByExpiry", () => {
  it("期限が近い順。期限切れが先頭", () => {
    const items = [
      { name: "C", expires_on: "2026-12-20" },
      { name: "A", expires_on: "2026-12-05" },
      { name: "B", expires_on: "2026-12-12" },
    ];
    expect([...items].sort(compareByExpiry).map((i) => i.name)).toEqual(["A", "B", "C"]);
  });

  it("同じ日は、商品名の順", () => {
    const items = [
      { name: "みそ汁", expires_on: "2026-12-12" },
      { name: "おかゆ", expires_on: "2026-12-12" },
    ];
    expect([...items].sort(compareByExpiry).map((i) => i.name)).toEqual(["おかゆ", "みそ汁"]);
  });
});
