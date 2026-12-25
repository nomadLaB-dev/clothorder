import { describe, expect, it } from "vitest";
import {
  describeSkippedDays,
  describeSkips,
  describeWeekdays,
  diffSkippedDays,
  maskToWeekdays,
  weekdaysToMask,
} from "./skips";

describe("曜日とビットの変換（DB と同じ決まり: 月 = 1 … 日 = 64）", () => {
  it("曜日の配列から、ビットを作る", () => {
    expect(weekdaysToMask([1])).toBe(1);
    expect(weekdaysToMask([2])).toBe(2);
    expect(weekdaysToMask([7])).toBe(64);
    expect(weekdaysToMask([1, 3, 5])).toBe(21);
    expect(weekdaysToMask([1, 2, 3, 4, 5, 6, 7])).toBe(127);
  });

  it("ビットから、曜日の配列に戻せる（往復しても同じ）", () => {
    for (let mask = 1; mask <= 127; mask++) expect(weekdaysToMask(maskToWeekdays(mask))).toBe(mask);
    expect(maskToWeekdays(127)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(maskToWeekdays(2)).toEqual([2]);
  });

  it("範囲外・整数でない曜日が混ざると、0（不正）", () => {
    expect(weekdaysToMask([0])).toBe(0);
    expect(weekdaysToMask([8])).toBe(0);
    expect(weekdaysToMask([1.5])).toBe(0);
    expect(weekdaysToMask([1, 9])).toBe(0);
  });
});

describe("表示", () => {
  it("毎日・1 つの曜日・複数の曜日", () => {
    expect(describeWeekdays([1, 2, 3, 4, 5, 6, 7])).toBe("毎日");
    expect(describeWeekdays([2])).toBe("火曜");
    expect(describeWeekdays([5, 1, 3])).toBe("月・水・金曜");
    expect(describeWeekdays([])).toBe("（曜日なし）");
  });

  it("食事順（朝・昼・夕）に並べる", () => {
    expect(
      describeSkips([
        { meal: "hiru", weekdays: [2] },
        { meal: "asa", weekdays: [1, 2, 3, 4, 5, 6, 7] },
      ]),
    ).toEqual(["朝（毎日）", "昼（火曜）"]);
    expect(describeSkips(undefined)).toEqual([]);
    expect(describeSkips([])).toEqual([]);
  });
});

describe("基本食箋との、提供しない曜日の違い", () => {
  it("同じなら、違いなし（順序・重複・入っていない食事は気にしない）", () => {
    expect(diffSkippedDays({ hiru: [2] }, { hiru: [2, 2] })).toEqual([]);
    expect(diffSkippedDays({ asa: [] }, {})).toEqual([]);
    expect(diffSkippedDays(undefined, undefined)).toEqual([]);
    expect(diffSkippedDays({ yoru: [5, 1] }, { yoru: [1, 5] })).toEqual([]);
  });

  it("違う食事だけ、食事順に返す", () => {
    expect(diffSkippedDays({ hiru: [2], yoru: [1] }, { yoru: [1, 7] })).toEqual([
      { meal: "hiru", base: [2], next: [] },
      { meal: "yoru", base: [1], next: [1, 7] },
    ]);
  });

  it("基本食箋が空（比べる元なし）でも、入力側に提供しない曜日があれば違い", () => {
    expect(diffSkippedDays(undefined, { asa: [1, 2, 3, 4, 5, 6, 7] })).toEqual([
      { meal: "asa", base: [], next: [1, 2, 3, 4, 5, 6, 7] },
    ]);
  });

  it("説明", () => {
    expect(describeSkippedDays([])).toBe("毎日、提供する");
    expect(describeSkippedDays([2])).toBe("火曜は提供しない");
    expect(describeSkippedDays([1, 3, 5])).toBe("月・水・金曜は提供しない");
    expect(describeSkippedDays([1, 2, 3, 4, 5, 6, 7])).toBe("提供しない（毎日）");
  });
});
