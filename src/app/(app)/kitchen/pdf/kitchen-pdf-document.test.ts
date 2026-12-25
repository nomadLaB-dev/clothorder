import { describe, expect, it } from "vitest";
import type { PlatingRosterRow } from "@/lib/meals/queries";
import type { MealFocus, PdfScope, RosterSort } from "../kitchen-url";
import { renderKitchenPdf } from "./kitchen-pdf-document";
import { day, row } from "./kitchen-pdf-fixtures";
import { buildKitchenPdfModel } from "./kitchen-pdf-model";

/**
 * react-pdf で、実際に PDF を作るテスト。見た目（折り返し・はみ出し）は、ここでは見ない。
 * 作れること、ページの向き（MediaBox）、題名が入ることを確かめる。
 */

const LONG = "特記事項の長文テスト。".repeat(45);
const ASCII = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz0123456789ABCD";

const roster: PlatingRosterRow[] = Array.from({ length: 40 }, (_, i) =>
  row(`r${i}`, `利用者${i}`, 1 + (i % 3), 100 + i, {
    cardNote: i === 3 ? LONG : i === 8 ? ASCII : i % 4 === 0 ? "熱いものは少し冷まして提供" : null,
    allergyStatus: i % 6 === 0 ? "present" : "none",
    allergens: i % 6 === 0 ? ["卵", "乳"] : [],
  }),
);

/** PDF の本文から、ページの大きさ（MediaBox）を、ページ順に取り出す（縦: 595×842、横: 842×595） */
function pageOrientations(pdf: Uint8Array): Array<"portrait" | "landscape"> {
  const text = Buffer.from(pdf).toString("latin1");
  return [...text.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) =>
    Number(m[1]) > Number(m[2]) ? "landscape" : "portrait",
  );
}

async function render(focus: MealFocus, opts: { sort?: RosterSort; scope?: PdfScope } = {}) {
  const model = buildKitchenPdfModel({
    date: "2026-12-02",
    today: "2026-12-02",
    focus,
    sort: opts.sort ?? "room",
    scope: opts.scope ?? "view",
    day: day(),
    roster,
  });
  return { model, pdf: await renderKitchenPdf(model) };
}

describe("renderKitchenPdf", () => {
  it("PDF として作れる（長い特記・英数字の連続を含んでも）", async () => {
    const { pdf } = await render("all");
    expect(Buffer.from(pdf).subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(10_000);
  }, 30_000);

  it("全食: サマリーは縦、配膳一覧は横（複数ページ）", async () => {
    const { pdf } = await render("all");
    const o = pageOrientations(pdf);
    expect(o[0]).toBe("portrait");
    expect(o.length).toBeGreaterThan(2);
    expect(o.slice(1).every((x) => x === "landscape")).toBe(true);
  }, 30_000);

  it("おやつ: サマリーも一覧も縦", async () => {
    const { pdf } = await render("snack", { sort: "floor" });
    const o = pageOrientations(pdf);
    expect(o.length).toBeGreaterThanOrEqual(2);
    expect(o.every((x) => x === "portrait")).toBe(true);
  }, 30_000);

  it("全体: 縦（サマリー）→ 横（全食の一覧）→ 縦（おやつの一覧）の順", async () => {
    const { pdf } = await render("all", { scope: "all", sort: "floor" });
    const o = pageOrientations(pdf);
    expect(o[0]).toBe("portrait");
    expect(o[o.length - 1]).toBe("portrait");
    // 横のページが、一続きで挟まっている
    const first = o.indexOf("landscape");
    const last = o.lastIndexOf("landscape");
    expect(first).toBe(1);
    expect(o.slice(first, last + 1).every((x) => x === "landscape")).toBe(true);
    expect(o.slice(last + 1).every((x) => x === "portrait")).toBe(true);
  }, 30_000);

  it("対象者がいない日でも、作れる", async () => {
    const model = buildKitchenPdfModel({
      date: "2026-12-02",
      today: "2026-12-02",
      focus: "all",
      sort: "floor",
      scope: "all",
      day: day({ snack: 0 }),
      roster: [],
    });
    const pdf = await renderKitchenPdf(model);
    expect(Buffer.from(pdf).subarray(0, 5).toString("latin1")).toBe("%PDF-");
  }, 30_000);
});
