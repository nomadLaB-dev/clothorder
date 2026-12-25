import { describe, expect, it } from "vitest";
import { groupCandidates, isEligibility } from "./eligibility";

const residents = [
  { id: "a", name: "A なし", room: 101 },
  { id: "b", name: "B 卵", room: 102 },
  { id: "c", name: "C えび", room: 103 },
  { id: "d", name: "D 未確認", room: 104 },
  { id: "e", name: "E 退所", room: 105 },
];

describe("groupCandidates", () => {
  it("食べられる人・未確認の人・出せない人に、分ける（部屋順）", () => {
    const g = groupCandidates(
      [
        { resident_id: "b", eligibility: "ok" },
        { resident_id: "a", eligibility: "ok" },
        { resident_id: "c", eligibility: "allergen" },
        { resident_id: "d", eligibility: "resident_unconfirmed" },
      ],
      residents,
    );
    expect(g.ok.map((r) => r.name)).toEqual(["A なし", "B 卵"]);
    expect(g.unconfirmed.map((r) => r.name)).toEqual(["D 未確認"]);
    expect(g.blocked.map((r) => r.name)).toEqual(["C えび"]);
    expect(g.leftoverUnconfirmed).toBe(false);
  });

  it("【安全】余りのアレルゲンが未確認なら、誰も「食べられる」に入らない", () => {
    const g = groupCandidates(
      residents.slice(0, 4).map((r) => ({ resident_id: r.id, eligibility: "leftover_unconfirmed" })),
      residents,
    );
    expect(g.ok).toEqual([]);
    expect(g.leftoverUnconfirmed).toBe(true);
    expect(g.blocked).toHaveLength(4);
  });

  it("【安全】未知の判定値は、「食べられる」に入れない", () => {
    const g = groupCandidates([{ resident_id: "a", eligibility: "weird" }, { resident_id: "b", eligibility: null }], residents);
    expect(g.ok).toEqual([]);
    expect(g.blocked.map((r) => r.id).sort()).toEqual(["a", "b"]);
  });

  it("入所中でない人は、どこにも出さない。利用者が見つからない行は、無視する", () => {
    const g = groupCandidates(
      [{ resident_id: "e", eligibility: "not_in_residence" }, { resident_id: "zzz", eligibility: "ok" }],
      residents,
    );
    expect(g.ok).toEqual([]);
    expect(g.blocked).toEqual([]);
    expect(g.unconfirmed).toEqual([]);
  });

  it("部屋が数字の大きさで並ぶ（2 < 10）", () => {
    const rs = [
      { id: "x", name: "X", room: 10 },
      { id: "y", name: "Y", room: 2 },
    ];
    const g = groupCandidates(
      [{ resident_id: "x", eligibility: "ok" }, { resident_id: "y", eligibility: "ok" }],
      rs,
    );
    expect(g.ok.map((r) => r.id)).toEqual(["y", "x"]);
  });
});

describe("isEligibility", () => {
  it("5 つの判定だけを受け付ける", () => {
    for (const v of ["ok", "allergen", "resident_unconfirmed", "leftover_unconfirmed", "not_in_residence"]) {
      expect(isEligibility(v)).toBe(true);
    }
    expect(isEligibility("maybe")).toBe(false);
    expect(isEligibility(null)).toBe(false);
  });
});
