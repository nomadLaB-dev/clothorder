import { describe, expect, it } from "vitest";
import { mealSlotIndex } from "./meal-slot";

describe("mealSlotIndex", () => {
  it("基準日（2000-01-01）の朝は 0", () => {
    expect(mealSlotIndex("2000-01-01", "asa")).toBe(0);
    expect(mealSlotIndex("2000-01-01", "yoru")).toBe(2);
  });

  it("DB の meal_slot_index と同じ値（2026-12-10 は、2000-01-01 から 9,840 日後。DB で確認した値）", () => {
    expect(mealSlotIndex("2026-12-10", "asa")).toBe(9840 * 3);
    expect(mealSlotIndex("2026-12-10", "hiru")).toBe(9840 * 3 + 1);
  });

  it("翌日の朝は、前日の夕の、次の番号", () => {
    expect(mealSlotIndex("2026-12-11", "asa") - mealSlotIndex("2026-12-10", "yoru")).toBe(1);
  });

  it("月・年・うるう日をまたいでも、連続する", () => {
    expect(mealSlotIndex("2027-01-01", "asa") - mealSlotIndex("2026-12-31", "yoru")).toBe(1);
    expect(mealSlotIndex("2028-03-01", "asa") - mealSlotIndex("2028-02-29", "yoru")).toBe(1);
  });

  it("存在しない日付は、例外", () => {
    expect(() => mealSlotIndex("2026-02-30", "asa")).toThrow(RangeError);
  });
});
