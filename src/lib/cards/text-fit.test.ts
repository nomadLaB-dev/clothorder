import { describe, expect, it } from "vitest";
import { charWidthEm, fitText, textWidthEm, wrapLines } from "./text-fit";

const LONG90 =
  "嚥下機能低下のためミキサー食。とろみは中間とろみ(濃度3)で、水分摂取時は必ず見守りを行い、義歯は食後に必ず洗浄、夜間は外して保管。";
const ASCII70 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz0123456789ABCD";
const LONG500 = "特記事項の長文テスト。".repeat(45);

describe("文字の幅", () => {
  it("漢字・かな・全角記号は 1em、半角カナは 0.5em、ASCII は文字ごとの幅", () => {
    expect(charWidthEm("嚥")).toBe(1);
    expect(charWidthEm("ー")).toBe(1);
    expect(charWidthEm("（")).toBe(1);
    expect(charWidthEm("①")).toBe(1);
    expect(charWidthEm("ｱ")).toBe(0.5);
    expect(charWidthEm("0")).toBeCloseTo(0.59, 2);
    expect(charWidthEm("W")).toBeGreaterThan(charWidthEm("i"));
    expect(textWidthEm("普通")).toBe(2);
  });
});

describe("wrapLines", () => {
  it("つなげると、元の文字列に戻る", () => {
    for (const text of [LONG90, ASCII70, LONG500, "①熱いものは冷ます ②魚は肉に代替", "a b  c"]) {
      expect(wrapLines(text, 10).join("")).toBe(text);
    }
  });

  it("幅（em）を超えない", () => {
    for (const line of wrapLines(LONG90, 12)) expect(textWidthEm(line.trimEnd())).toBeLessThanOrEqual(12);
    for (const line of wrapLines(ASCII70, 12)) expect(textWidthEm(line)).toBeLessThanOrEqual(12);
  });

  it("開き括弧を行末に、句読点を行頭に置かない", () => {
    const lines = wrapLines("とろみ剤（小）添付です。ゆっくり介助する。", 5);
    for (const l of lines) expect(l.trimEnd().endsWith("（")).toBe(false);
    for (const l of lines.slice(1)) expect("。、）」ー".includes(Array.from(l)[0])).toBe(false);
  });

  it("改行は、そのまま改行にする", () => {
    expect(wrapLines("あ\nい", 10)).toEqual(["あ", "い"]);
  });

  it("極端に狭い枠でも、1 文字ずつ並べて、文字を落とさない", () => {
    expect(wrapLines("ABCDEFGHIJKL", 1.2).join("")).toBe("ABCDEFGHIJKL");
  });
});

describe("fitText", () => {
  const base = { width: 200, lineHeight: 1.25, maxFont: 14, minFont: 6 };

  it("短い文字は、上限の大きさのまま、収まる", () => {
    const r = fitText({ ...base, text: "刻み注意", height: 40 });
    expect(r).toMatchObject({ fontSize: 14, truncated: false, shrunk: false });
    expect(r.text).toBe("刻み注意");
  });

  it("収まらないときは、収まる最大の大きさまで小さくする（省略しない）", () => {
    const r = fitText({ ...base, text: LONG90, height: 60 });
    expect(r.truncated).toBe(false);
    expect(r.shrunk).toBe(true);
    expect(r.fontSize).toBeLessThan(14);
    expect(r.fontSize).toBeGreaterThanOrEqual(6);
    expect(r.text).toBe(LONG90);
    expect(r.height).toBeLessThanOrEqual(60 + 1e-6);
    // 1 段階（0.5pt）大きくすると、収まらない
    const bigger = wrapLines(LONG90, (200 * 0.97) / (r.fontSize + 0.5));
    expect(bigger.length * (r.fontSize + 0.5) * 1.25).toBeGreaterThan(60);
  });

  it("最小の大きさでも収まらないときは、「…」で省略して、省略したと返す", () => {
    const r = fitText({ ...base, text: LONG500, height: 40 });
    expect(r.truncated).toBe(true);
    expect(r.fontSize).toBe(6);
    expect(r.text.endsWith("…")).toBe(true);
    expect(r.height).toBeLessThanOrEqual(40 + 1e-6);
    expect(r.text.length).toBeLessThan(LONG500.length);
    expect(LONG500.startsWith(r.text.slice(0, -1))).toBe(true);
  });

  it("英数字の連続も、枠の中で折り返して収める（途中で切れて、幅を超えない）", () => {
    const r = fitText({ ...base, text: ASCII70, height: 40 });
    expect(r.truncated).toBe(false);
    expect(r.lines.length).toBeGreaterThan(1);
    for (const line of r.lines) expect(textWidthEm(line) * r.fontSize).toBeLessThanOrEqual(200);
  });

  it("行数の上限（maxLines）を守る", () => {
    const r = fitText({ ...base, text: LONG90, height: 400, maxLines: 2 });
    expect(r.lines.length).toBeLessThanOrEqual(2);
  });

  it("preferences: 1 行で収まる大きさがあれば、折り返さずに小さくする", () => {
    const common = { text: "軟飯（大）", width: 80, height: 100, maxFont: 28, minFont: 9, lineHeight: 1.15 };
    const single = fitText({ ...common, preferences: [{ lines: 1, minFont: 12 }] });
    expect(single.lines).toHaveLength(1);
    expect(single.fontSize).toBeGreaterThanOrEqual(12);
    expect(single.fontSize).toBeLessThan(28);
    // 指定しないと、いちばん大きい文字を選んで、折り返す
    const wrapped = fitText(common);
    expect(wrapped.lines.length).toBeGreaterThan(1);
  });

  it("preferences は、書いた順に試す（1 行の大きい文字 → 2 行 → 1 行の小さい文字）", () => {
    const common = { width: 80, height: 100, maxFont: 28, minFont: 9, lineHeight: 1.15 };
    const prefs = [{ lines: 1, minFont: 18 }, { lines: 2, minFont: 20, nextLineStart: /^（/ }, { lines: 1, minFont: 11 }];
    // 4 文字: 1 行で 18pt 以上
    expect(fitText({ ...common, text: "ミキサー", preferences: prefs })).toMatchObject({ lines: ["ミキサー"] });
    // 5 文字（括弧つき）: 1 行だと 18pt に届かない → 2 行で 20pt 以上
    const two = fitText({ ...common, text: "軟飯（大）", preferences: prefs });
    expect(two.lines).toEqual(["軟飯", "（大）"]);
    expect(two.fontSize).toBeGreaterThanOrEqual(20);
    // 5 文字（カタカナ）: 2 行にすれば大きくなるが、切れ目が不自然（ミキ / サー食）なので、1 行で小さく（単語を割らない）
    const kata = fitText({ ...common, text: "ミキサー食", preferences: prefs });
    expect(kata.lines).toEqual(["ミキサー食"]);
    expect(kata.fontSize).toBeLessThan(18);
    expect(kata.fontSize).toBeGreaterThanOrEqual(11);
  });

  it("preferences のどれにも当てはまらないときは、通常の探し方（収まる中で、いちばん大きい文字）", () => {
    const r = fitText({
      text: "ミキサー食（ゼリー状）",
      width: 80, height: 100, maxFont: 28, minFont: 9, lineHeight: 1.15,
      preferences: [{ lines: 1, minFont: 18 }],
    });
    expect(r.lines.length).toBeGreaterThan(1);
    expect(r.truncated).toBe(false);
  });

  it("空の文字は、何も描かない", () => {
    expect(fitText({ ...base, text: "", height: 40 })).toMatchObject({ lines: [], truncated: false, height: 0 });
  });

  it("issue の 4 サンプル × 狭い・広い枠: 結果は、常に枠の高さの中（収まらなければ省略）", () => {
    const samples = [LONG90, ASCII70, LONG500, "①熱いものは冷ます ②魚は肉に代替 ③とろみ剤（小）添付 ④誤嚥注意・ゆっくり介助 ⑤乳製品は代替 ⑥カレーはルー別皿 ⑦刻み ⑧家族持込あり"];
    for (const text of samples) {
      for (const [width, height] of [[280, 65], [160, 40], [90, 30]] as const) {
        const r = fitText({ text, width, height, maxFont: 13, minFont: 5.5, lineHeight: 1.25 });
        expect(r.height, `${width}x${height}`).toBeLessThanOrEqual(height + 1e-6);
        for (const line of r.lines) expect(textWidthEm(line.trimEnd()) * r.fontSize).toBeLessThanOrEqual(width);
        if (!r.truncated) expect(r.text).toBe(text);
      }
    }
  });
});
