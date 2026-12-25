import { describe, expect, it } from "vitest";
import { DEFAULT_TEMPLATE_ID, PAPER, TEMPLATES, findLayout, findTemplate, fontScale, paginate, perSheet, sheetMargins } from "./templates";

describe("templates", () => {
  it("初期値は、A4 の 1/8（105 × 74.25 mm、2 列 × 4 行 = 8 枚）", () => {
    const t = findTemplate(undefined);
    expect(t.id).toBe(DEFAULT_TEMPLATE_ID);
    expect([t.cardWidth, t.cardHeight, t.cols, t.rows]).toEqual([105, 74.25, 2, 4]);
    expect(perSheet(t)).toBe(8);
  });

  it("すべてのプリセットが、A4 の用紙に、収まる", () => {
    for (const t of TEMPLATES) {
      expect(t.cols * t.cardWidth).toBeLessThanOrEqual(PAPER.width);
      expect(t.rows * t.cardHeight).toBeLessThanOrEqual(PAPER.height);
    }
  });

  it("A4 の 1/8 は、用紙を、ちょうど埋める（余白 0）", () => {
    expect(sheetMargins(findTemplate("a4-eighth"))).toEqual({ x: 0, y: 0 });
  });

  it("45 × 60 mm は、3 列 × 6 行 = 18 枚。余白は、左右・上下の、中央寄せ", () => {
    const t = findTemplate("tag-45x60");
    expect(perSheet(t)).toBe(18);
    expect(sheetMargins(t)).toEqual({ x: 15, y: 13.5 });
  });

  it("未知の ID は、初期値になる", () => {
    expect(findTemplate("hack").id).toBe(DEFAULT_TEMPLATE_ID);
  });

  it("用紙 1 枚ぶんずつに、分ける", () => {
    const t = findTemplate("a4-eighth");
    const items = Array.from({ length: 19 }, (_, i) => i);
    const pages = paginate(items, t);
    expect(pages.map((p) => p.length)).toEqual([8, 8, 3]);
    expect(paginate([], t)).toEqual([]);
  });

  it("文字の倍率は、札の高さと幅の小さいほうの比（A4 の 1/8 = 1）", () => {
    expect(fontScale(findTemplate("a4-eighth"))).toBe(1);
    // 45 × 60 mm: 高さの比 0.61、幅の比 0.57。狭いほう（幅）に合わせる
    expect(fontScale(findTemplate("tag-45x60"))).toBe(0.57);
  });

  it("細長い札（高さに余裕がある）は、幅に合わせる", () => {
    const wide = { id: "x", label: "x", cardWidth: 52.5, cardHeight: 74.25, cols: 4, rows: 4 };
    expect(fontScale(wide)).toBe(0.5);
  });

  it("レイアウトは、3 分割が初期値", () => {
    expect(findLayout(undefined)).toBe("three");
    expect(findLayout("two")).toBe("two");
    expect(findLayout("x")).toBe("three");
  });
});
