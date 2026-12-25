import { describe, expect, it } from "vitest";
import type { CardContent } from "@/lib/cards/content";
import { findTemplate, paginate, TEMPLATES, type CardLayout } from "@/lib/cards/templates";
import { renderCardsPdf } from "./cards-pdf-document";

/**
 * react-pdf で、実際に食札の PDF を作るテスト。文字の見た目は、ここでは見ない
 * （札の中の配置・文字の大きさは、card-layout.test.ts で確かめている）。
 * 作れること、用紙が縦の A4 であること、札の枚数に合うページ数になることを確かめる。
 */

const LONG500 = "特記事項の長文テスト。".repeat(45);
const ASCII70 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz0123456789ABCD";

const sample = (i: number): CardContent => ({
  name: `利用者 ${i}`,
  staple: { label: i % 3 === 0 ? "軟飯（大）" : "普通", color: "#fde68a" },
  side: { label: "ミキサー食", color: "#fbcfe8" },
  soup: { label: "具あり", color: "#ffffff" },
  note: i % 5 === 0 ? LONG500 : i % 4 === 0 ? ASCII70 : i % 3 === 0 ? "熱いものは少し冷まして提供" : null,
  utensils: i % 2 === 0 ? ["はし", "スプーン"] : [],
});

function mediaBoxes(pdf: Uint8Array): Array<[number, number]> {
  const text = Buffer.from(pdf).toString("latin1");
  return [...text.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => [Number(m[1]), Number(m[2])]);
}

describe("renderCardsPdf", () => {
  it("すべてのテンプレート・レイアウトで、PDF を作れる（長い特記・英数字の連続を含んでも）", async () => {
    for (const template of TEMPLATES) {
      for (const layout of ["three", "two"] as CardLayout[]) {
        const cards = Array.from({ length: 20 }, (_, i) => sample(i));
        const pdf = await renderCardsPdf({ cards, layout, template, title: "食札" });
        expect(Buffer.from(pdf).subarray(0, 5).toString("latin1"), `${template.id}/${layout}`).toBe("%PDF-");
        // 用紙 1 枚ぶんずつ（A4 の 1/8 は 8 枚、45×60 は 18 枚）。すべて縦の A4
        const pages = mediaBoxes(pdf);
        expect(pages.length, `${template.id}/${layout}`).toBe(paginate(cards, template).length);
        for (const [w, h] of pages) {
          expect(w).toBeCloseTo(595.28, 0);
          expect(h).toBeCloseTo(841.89, 0);
        }
      }
    }
  }, 60_000);

  it("札が 1 枚でも、作れる", async () => {
    const pdf = await renderCardsPdf({ cards: [sample(1)], layout: "three", template: findTemplate("a4-eighth"), title: "食札" });
    expect(mediaBoxes(pdf)).toHaveLength(1);
  }, 30_000);
});
