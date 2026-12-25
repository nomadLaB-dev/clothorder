import { describe, expect, it } from "vitest";
import type { CardContent } from "./content";
import { layoutCard } from "./card-layout";
import { findTemplate, TEMPLATES, type CardLayout } from "./templates";

const LONG90 =
  "嚥下機能低下のためミキサー食。とろみは中間とろみ(濃度3)で、水分摂取時は必ず見守りを行い、義歯は食後に必ず洗浄、夜間は外して保管。";
const ASCII70 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz0123456789ABCD";
const LONG500 = "特記事項の長文テスト。".repeat(45);
const LIST = "①熱いものは冷ます ②魚は肉に代替 ③とろみ剤（小）添付 ④誤嚥注意・ゆっくり介助 ⑤乳製品は代替 ⑥カレーはルー別皿 ⑦刻み ⑧家族持込あり";

const card = (over: Partial<CardContent> = {}): CardContent => ({
  name: "利用者 A",
  staple: { label: "普通", color: "#ffffff" },
  side: { label: "普通", color: "#ffffff" },
  soup: { label: "普通", color: "#ffffff" },
  note: null,
  utensils: [],
  ...over,
});

const LAYOUTS: CardLayout[] = ["three", "two"];

describe("layoutCard: 札の中の配置", () => {
  it("要素の高さの合計が、札の内側の高さを超えない（重ならない）", () => {
    const notes = [null, "刻み注意", LONG90, ASCII70, LONG500, LIST];
    for (const template of TEMPLATES) {
      for (const layout of LAYOUTS) {
        for (const note of notes) {
          for (const utensils of [[], ["はし"], ["スプーン", "フォーク", "とろみ用スプーン", "介助用スプーン"]]) {
            const r = layoutCard(card({ note, utensils }), layout, template);
            const gaps = 1 + (r.note ? 1 : 0) + (r.utensils ? 1 : 0);
            const used = r.name.boxHeight + (r.note?.boxHeight ?? 0) + (r.utensils?.boxHeight ?? 0) + r.cellsHeight + gaps * r.gap;
            const label = `${template.id}/${layout}/${note?.slice(0, 6)}/${utensils.length}`;
            expect(used, label).toBeLessThanOrEqual(r.height + 1e-6);
            expect(r.cellsHeight, label).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it("特記が長くても、セルの高さは、札の内側の 4 割以上を残す（押しつぶさない）", () => {
    for (const template of TEMPLATES) {
      for (const layout of LAYOUTS) {
        for (const note of [LONG90, ASCII70, LONG500, LIST]) {
          const r = layoutCard(card({ note, utensils: ["はし", "スプーン"] }), layout, template);
          expect(r.cellsHeight, `${template.id}/${layout}`).toBeGreaterThanOrEqual(r.height * 0.4 - 1e-6);
        }
      }
    }
  });

  it("特記なし・食具なしなら、セルが、いちばん大きい（空いた場所を、セルが使う）", () => {
    const t = findTemplate("a4-eighth");
    const bare = layoutCard(card(), "three", t);
    const withNote = layoutCard(card({ note: LONG90, utensils: ["はし"] }), "three", t);
    expect(bare.cellsHeight).toBeGreaterThan(withNote.cellsHeight);
    expect(bare.cellsHeight).toBeGreaterThan(bare.height * 0.7);
  });

  it("文字が、これまでより大きい（A4 の 1/8: 氏名 15pt→22pt、主食など 14pt→28pt 以上、食具 8pt→13pt、セルの見出し 8pt→11pt）", () => {
    const r = layoutCard(card({ utensils: ["はし"] }), "three", findTemplate("a4-eighth"));
    expect(r.name.fit.fontSize).toBe(22);
    for (const c of r.cells) expect(c.label.fontSize).toBeGreaterThanOrEqual(28);
    expect(r.utensils!.fit.fontSize).toBe(13);
    expect(r.titleFont).toBe(11);
  });

  it("2 分割は、セルが広いので、3 分割より、文字が大きいか同じ", () => {
    const t = findTemplate("a4-eighth");
    const c = card({ staple: { label: "ミキサー食", color: "#fff" } });
    const three = layoutCard(c, "three", t).cells[0].label.fontSize;
    const two = layoutCard(c, "two", t).cells[0].label.fontSize;
    expect(two).toBeGreaterThanOrEqual(three);
  });

  it("主食名: 1 行で大きいなら 1 行。括弧つきの長めの名前は、2 行にして大きく。カタカナの長い名前は、割らずに 1 行で小さく", () => {
    const t = findTemplate("a4-eighth");
    const label = (text: string) => layoutCard(card({ staple: { label: text, color: "#fff" } }), "three", t).cells[0].label;
    const four = label("ミキサー");
    expect(four.lines).toEqual(["ミキサー"]);
    expect(four.fontSize).toBeGreaterThanOrEqual(18);
    const five = label("軟飯（大）");
    expect(five.lines).toEqual(["軟飯", "（大）"]);
    expect(five.fontSize).toBeGreaterThanOrEqual(20);
    const kata = label("ミキサー食");
    expect(kata.lines).toEqual(["ミキサー食"]);
    expect(kata.fontSize).toBeGreaterThanOrEqual(11);
  });
});

describe("layoutCard: 特記が収まらないとき", () => {
  it("issue の 4 サンプル: 約 90 字・項目の羅列・英数字 70 字は、省略せずに収まる（A4 の 1/8、45×60mm の両方）", () => {
    for (const template of TEMPLATES) {
      for (const layout of LAYOUTS) {
        for (const note of [LONG90, LIST, ASCII70]) {
          const r = layoutCard(card({ note, utensils: ["はし"] }), layout, template);
          expect(r.truncated, `${template.id}/${layout}/${note.slice(0, 6)}`).toEqual([]);
          expect(r.note!.fit.text).toBe(note);
        }
      }
    }
  });

  it("約 500 字は、最小の大きさでも収まらず、「…」で省略して、特記が省略されると分かる", () => {
    for (const template of TEMPLATES) {
      for (const layout of LAYOUTS) {
        const r = layoutCard(card({ note: LONG500 }), layout, template);
        expect(r.truncated, `${template.id}/${layout}`).toEqual(["特記"]);
        expect(r.note!.fit.text.endsWith("…")).toBe(true);
        expect(r.note!.fit.fontSize).toBeGreaterThanOrEqual(5.5);
      }
    }
  });

  it("短い特記は、縮めない。場所に入りきらない長さの特記は、収めるために縮める（noteShrunk）", () => {
    const t = findTemplate("a4-eighth");
    expect(layoutCard(card({ note: "刻み注意" }), "three", t).noteShrunk).toBe(false);
    // 約 65 字の文は、A4 の 1/8 なら、最大の大きさ（13pt）のまま収まる
    expect(layoutCard(card({ note: LONG90 }), "three", t).noteShrunk).toBe(false);
    // 倍の長さ（約 130 字）は、縮めれば、省略せずに収まる
    const r = layoutCard(card({ note: LONG90 + LONG90 }), "three", t);
    expect(r.noteShrunk).toBe(true);
    expect(r.truncated).toEqual([]);
    expect(r.note!.fit.fontSize).toBeLessThan(13);
  });

  it("長い氏名・食具も、省略するときは、省略した箇所に出る", () => {
    const t = findTemplate("tag-45x60");
    const r = layoutCard(
      card({ name: "とても長い名前の利用者さんの氏名がここに入る場合のテスト用の文字列です", utensils: ["あ".repeat(200)] }),
      "three",
      t,
    );
    expect(r.truncated).toContain("氏名");
    expect(r.truncated).toContain("食具");
  });

  it("特記・食具がなければ、null", () => {
    const r = layoutCard(card(), "three", findTemplate("a4-eighth"));
    expect(r.note).toBeNull();
    expect(r.utensils).toBeNull();
  });
});
