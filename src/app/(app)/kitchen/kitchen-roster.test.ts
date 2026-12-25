import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PlatingRosterRow, PlatingSlotInfo } from "@/lib/meals/queries";
import { KitchenRoster } from "./kitchen-roster";
import type { MealFocus, RosterSort } from "./kitchen-url";

const slot = (meal: "asa" | "hiru" | "yoru"): PlatingSlotInfo => ({
  meal,
  cancelled: false,
  issue: null,
  staple: "普通",
  stapleColor: "#ffffff",
  side: "普",
  soup: "具あり",
  signature: "普通|普|具あり",
});

const row = (id: string, name: string, floor: number | null, room: number | null, over: Partial<PlatingRosterRow> = {}): PlatingRosterRow => ({
  residentId: id,
  name,
  furigana: null,
  room,
  floor,
  allergyStatus: "none",
  allergens: [],
  allergyNote: null,
  restrictions: [],
  utensils: ["スプーン"],
  cardNote: "刻み注意",
  meals: { asa: slot("asa"), hiru: slot("hiru"), yoru: slot("yoru") },
  snack: true,
  hasCancelled: false,
  hasIssue: false,
  hasMealDiff: false,
  ...over,
});

const rows: PlatingRosterRow[] = [
  row("a", "二階の人", 2, 201),
  row("b", "一階の人", 1, 101),
  row("c", "階なしの人", null, null, { snack: false }),
  row("d", "一階の人２", 1, 102),
];

function render(focus: MealFocus, sort: RosterSort = "room"): string {
  return renderToStaticMarkup(
    createElement(KitchenRoster, { rows, slotFocus: focus, sort, hrefDate: null }),
  );
}

/** thead の見出し（th）の文言を、順に取り出す */
function headers(html: string): string[] {
  const thead = html.match(/<thead>([\s\S]*?)<\/thead>/)?.[1] ?? "";
  return [...thead.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => m[1].replace(/<[^>]+>/g, ""));
}

describe("KitchenRoster: 食札特記・食具の列", () => {
  it("おやつビューでは、食札特記も食具も出さない（値も出さない）", () => {
    const html = render("snack");
    expect(headers(html)).toEqual(["部屋", "氏名", "アレルギー・制限", "おやつ"]);
    expect(html).not.toContain("食札特記");
    expect(html).not.toContain("食具");
    expect(html).not.toContain("刻み注意");
    expect(html).not.toContain("スプーン");
  });

  it("朝・昼・夕の個別ビューでは、食札特記と食具を別の列で出す", () => {
    for (const focus of ["asa", "hiru", "yoru"] as const) {
      const html = render(focus);
      expect(headers(html)).toEqual([
        "部屋", "氏名", "アレルギー・制限", "主食", "副食", "汁物", "食札特記", "食具",
      ]);
      expect(html).toContain("刻み注意");
      expect(html).toContain("スプーン");
    }
  });

  it("全食ビューでは、食札特記・食具を 1 列にまとめて出す", () => {
    const html = render("all");
    expect(headers(html)).toEqual(["部屋", "氏名", "アレルギー・制限", "朝食", "昼食", "夕食", "食札特記・食具"]);
    expect(html).toContain("刻み注意");
    expect(html).toContain("スプーン");
  });
});

describe("KitchenRoster: 階別の並び", () => {
  it("部屋順では、階の見出し行を出さない", () => {
    const html = render("all", "room");
    expect(html).not.toContain("roster-floor-row");
    expect(html).toContain("（部屋順）");
  });

  it("階別では、階の見出し行を、階の小さい順に出す。階なしは最後", () => {
    const html = render("all", "floor");
    expect(html).toContain("（階別）");
    const titles = [...html.matchAll(/<tr class="roster-floor-row"><th[^>]*>(.*?)<\/th>/g)].map((m) =>
      m[1].replace(/<[^>]+>/g, ""),
    );
    expect(titles).toEqual(["1階（2 人）", "2階（1 人）", "階なし（1 人）"]);
    // 階の中は、部屋順
    const order = ["一階の人", "一階の人２", "二階の人", "階なしの人"].map((n) => html.indexOf(`>${n}<`));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("階の見出し行の列数は、表の見出しの列数と同じ（どのビューでも）", () => {
    for (const focus of ["all", "asa", "hiru", "yoru", "snack"] as const) {
      const html = render(focus, "floor");
      const span = Number(html.match(/<tr class="roster-floor-row"><th[^>]*colSpan="(\d+)"/)?.[1] ?? html.match(/colSpan="(\d+)"/)?.[1]);
      expect(span, focus).toBe(headers(html).length);
    }
  });

  it("並び順の切り替えは、食事の指定を引き継ぐ", () => {
    const html = render("snack", "room");
    expect(html).toContain('href="/kitchen?meal=snack&amp;sort=floor"');
    expect(html).toContain('href="/kitchen?meal=snack"');
  });
});
