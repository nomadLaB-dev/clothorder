import { describe, expect, it } from "vitest";
import { sortMealsWithinResident } from "./meal-order";

const r = (meal_date: string, resident_id: string, meal: string) => ({ meal_date, resident_id, meal });

describe("sortMealsWithinResident", () => {
  it("同じ日・同じ利用者の中は、朝 → 昼 → 夕 → おやつ", () => {
    const rows = [r("2026-12-16", "a", "asa"), r("2026-12-16", "a", "hiru"), r("2026-12-16", "a", "snack"), r("2026-12-16", "a", "yoru")];
    expect(sortMealsWithinResident(rows).map((x) => x.meal)).toEqual(["asa", "hiru", "yoru", "snack"]);
  });

  it("利用者・日付の並び（DB の順）は、変えない", () => {
    const rows = [
      r("2026-12-16", "b", "snack"), r("2026-12-16", "b", "asa"),
      r("2026-12-16", "a", "yoru"), r("2026-12-16", "a", "asa"),
      r("2026-12-15", "b", "yoru"), r("2026-12-15", "b", "asa"),
    ];
    expect(sortMealsWithinResident(rows).map((x) => `${x.meal_date}/${x.resident_id}/${x.meal}`)).toEqual([
      "2026-12-16/b/asa", "2026-12-16/b/snack",
      "2026-12-16/a/asa", "2026-12-16/a/yoru",
      "2026-12-15/b/asa", "2026-12-15/b/yoru",
    ]);
  });

  it("空・知らない食事の区分でも、落ちない（知らない区分は、最後）", () => {
    expect(sortMealsWithinResident([])).toEqual([]);
    expect(sortMealsWithinResident([r("d", "a", "x"), r("d", "a", "asa")]).map((x) => x.meal)).toEqual(["asa", "x"]);
  });

  it("元の配列は、変えない", () => {
    const rows = [r("d", "a", "yoru"), r("d", "a", "asa")];
    sortMealsWithinResident(rows);
    expect(rows.map((x) => x.meal)).toEqual(["yoru", "asa"]);
  });
});
