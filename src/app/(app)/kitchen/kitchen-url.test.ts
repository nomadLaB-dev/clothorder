import { describe, expect, it } from "vitest";
import {
  focusedMealSlots,
  kitchenHref,
  kitchenPdfHref,
  parseMealFocus,
  parsePdfScope,
  parseRosterSort,
} from "./kitchen-url";

describe("parsePdfScope", () => {
  it("all だけを全体にする。不正な値や未指定は、画面の表示に追従する", () => {
    expect(parsePdfScope("all")).toBe("all");
    expect(parsePdfScope("view")).toBe("view");
    expect(parsePdfScope("everything")).toBe("view");
    expect(parsePdfScope(undefined)).toBe("view");
  });
});

describe("kitchenPdfHref", () => {
  it("日付は、必ず付ける（既定の食事・並び順でも）", () => {
    expect(kitchenPdfHref("2026-12-02", "all", "room")).toBe("/kitchen/pdf?date=2026-12-02");
  });

  it("画面の食事のタブと、並び順を引き継ぐ", () => {
    expect(kitchenPdfHref("2026-12-02", "hiru", "floor")).toBe("/kitchen/pdf?date=2026-12-02&meal=hiru&sort=floor");
    expect(kitchenPdfHref("2026-12-02", "snack", "room")).toBe("/kitchen/pdf?date=2026-12-02&meal=snack");
  });

  it("全体のときは scope=all を付け、食事の指定は付けない。並び順は引き継ぐ", () => {
    expect(kitchenPdfHref("2026-12-02", "hiru", "floor", "all")).toBe("/kitchen/pdf?date=2026-12-02&scope=all&sort=floor");
    expect(kitchenPdfHref("2026-12-02", "snack", "room", "all")).toBe("/kitchen/pdf?date=2026-12-02&scope=all");
  });
});

describe("parseMealFocus", () => {
  it("不正な値や未指定は、全食にする", () => {
    expect(parseMealFocus(undefined)).toBe("all");
    expect(parseMealFocus("brunch")).toBe("all");
    expect(parseMealFocus("snack")).toBe("snack");
    expect(parseMealFocus("hiru")).toBe("hiru");
  });
});

describe("focusedMealSlots", () => {
  it("全食は 3 食、おやつは空、個別はその食事だけ", () => {
    expect(focusedMealSlots("all")).toEqual(["asa", "hiru", "yoru"]);
    expect(focusedMealSlots("snack")).toEqual([]);
    expect(focusedMealSlots("yoru")).toEqual(["yoru"]);
  });
});

describe("parseRosterSort", () => {
  it("floor だけを階別にする。不正な値や未指定は、部屋順", () => {
    expect(parseRosterSort("floor")).toBe("floor");
    expect(parseRosterSort("room")).toBe("room");
    expect(parseRosterSort("name")).toBe("room");
    expect(parseRosterSort(undefined)).toBe("room");
  });
});

describe("kitchenHref", () => {
  it("既定（今日・全食・部屋順）は、パラメータを付けない", () => {
    expect(kitchenHref(null, "all")).toBe("/kitchen");
    expect(kitchenHref(null, "all", "room")).toBe("/kitchen");
  });

  it("日付・食事・並び順を、それぞれ引き継ぐ", () => {
    expect(kitchenHref("2026-12-02", "all")).toBe("/kitchen?date=2026-12-02");
    expect(kitchenHref(null, "snack")).toBe("/kitchen?meal=snack");
    expect(kitchenHref(null, "all", "floor")).toBe("/kitchen?sort=floor");
    expect(kitchenHref("2026-12-02", "hiru", "floor")).toBe("/kitchen?date=2026-12-02&meal=hiru&sort=floor");
  });
});
