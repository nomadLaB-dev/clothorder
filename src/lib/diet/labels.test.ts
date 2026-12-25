import { describe, expect, it } from "vitest";
import { MEAL_LABELS, isMealSlot, stapleLabel } from "./labels";

describe("stapleLabel", () => {
  it("炊き方 + 量の略称（括弧付き）", () => {
    expect(stapleLabel("軟飯", "大")).toBe("軟飯（大）");
    expect(stapleLabel("粥", "小")).toBe("粥（小）");
  });

  it("量が普通（略称が空）なら、括弧を付けない", () => {
    expect(stapleLabel("軟飯", "")).toBe("軟飯");
    expect(stapleLabel("普通", "  ")).toBe("普通");
  });

  it("米を使わない主食（量なし）は、炊き方だけ", () => {
    expect(stapleLabel("パンのみ")).toBe("パンのみ");
    expect(stapleLabel("洋食セット", null)).toBe("洋食セット");
  });
});

describe("meal slots", () => {
  it("朝・昼・夕の表示名", () => {
    expect(MEAL_LABELS).toEqual({ asa: "朝", hiru: "昼", yoru: "夕" });
  });

  it("isMealSlot は、未知の値を拒否する", () => {
    expect(isMealSlot("asa")).toBe(true);
    expect(isMealSlot("snack")).toBe(false);
    expect(isMealSlot(undefined)).toBe(false);
  });
});
