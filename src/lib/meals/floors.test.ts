import { describe, expect, it } from "vitest";
import { countSnackByFloor, groupByFloor, sortRoster } from "./floors";

const r = (name: string, floor: number | null, room: number | null, snack = false) => ({ name, floor, room, snack });

const rows = [
  r("あ", 2, 201, true),
  r("い", 1, 102, true),
  r("う", null, null, true),
  r("え", 1, 101, false),
  r("お", 2, 202, true),
  r("か", null, 301, false),
  r("き", 1, 101, true),
];

describe("sortRoster", () => {
  it("部屋順: 部屋 → 氏名。階は見ない。部屋が未設定の人は最後", () => {
    expect(sortRoster(rows, "room").map((x) => x.name)).toEqual(["え", "き", "い", "あ", "お", "か", "う"]);
  });

  it("階別: 階 → 部屋 → 氏名。階が未設定の人は最後（その中は、部屋 → 氏名）", () => {
    expect(sortRoster(rows, "floor").map((x) => x.name)).toEqual(["え", "き", "い", "あ", "お", "か", "う"]);
    // 階をまたいで部屋の並びが入れ替わるデータ（3 階の 150 号室が 2 階の 201 号室より先に来ない）
    const mixed = [r("甲", 2, 150), r("乙", 1, 301), r("丙", 1, 120)];
    expect(sortRoster(mixed, "room").map((x) => x.name)).toEqual(["丙", "甲", "乙"]);
    expect(sortRoster(mixed, "floor").map((x) => x.name)).toEqual(["丙", "乙", "甲"]);
  });

  it("元の配列は変えない", () => {
    const copy = [...rows];
    sortRoster(rows, "floor");
    expect(rows).toEqual(copy);
  });
});

describe("groupByFloor", () => {
  it("階の小さい順に分ける。階が未設定の人は、最後の 1 グループ", () => {
    const groups = groupByFloor(rows);
    expect(groups.map((g) => g.floor)).toEqual([1, 2, null]);
    expect(groups.map((g) => g.rows.map((x) => x.name))).toEqual([["え", "き", "い"], ["あ", "お"], ["か", "う"]]);
  });

  it("空なら、グループなし", () => {
    expect(groupByFloor([])).toEqual([]);
  });

  it("全員の階が未設定なら、「階なし」の 1 グループだけ", () => {
    expect(groupByFloor([r("x", null, 1), r("y", null, 2)]).map((g) => g.floor)).toEqual([null]);
  });
});

describe("countSnackByFloor", () => {
  it("おやつありの人だけを、階ごとに数える。階が未設定の人は最後", () => {
    expect(countSnackByFloor(rows)).toEqual([
      { floor: 1, count: 2 },
      { floor: 2, count: 2 },
      { floor: null, count: 1 },
    ]);
  });

  it("内訳の合計は、おやつありの人数と一致する", () => {
    const total = countSnackByFloor(rows).reduce((sum, x) => sum + x.count, 0);
    expect(total).toBe(rows.filter((x) => x.snack).length);
  });

  it("おやつが 0 人の階は出さない。誰もいなければ空", () => {
    expect(countSnackByFloor([r("a", 3, 301, false)])).toEqual([]);
    expect(countSnackByFloor([])).toEqual([]);
  });
});
