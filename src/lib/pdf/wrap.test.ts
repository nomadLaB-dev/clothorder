import { describe, expect, it } from "vitest";
import { MAX_UNBROKEN_RUN, splitWordForWrap } from "./wrap";

const strings = (word: string) => splitWordForWrap(word).map((p) => p.string);

describe("splitWordForWrap", () => {
  it("空の語は、何も返さない", () => {
    expect(splitWordForWrap("")).toEqual([]);
  });

  it("どの切れ目にも、ハイフンを付けない（hyphen: null）", () => {
    const parts = splitWordForWrap("とろみ剤（小）添付 ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(p.hyphen).toBeNull();
  });

  it("つなげると、元の語に戻る（文字を落とさない・増やさない）", () => {
    const samples = [
      "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz0123456789ABCD",
      "①熱いものは冷ます",
      "特記事項の長文テスト。".repeat(45),
      "とろみ剤（小）添付／誤嚥注意・ゆっくり介助",
      "1.5倍・A-1食・50%減",
      "  ",
      "😀絵文字𠮷野家",
    ];
    for (const s of samples) expect(strings(s).join("")).toBe(s);
  });

  describe("英数字", () => {
    it("短い連続は、途中で切らない", () => {
      expect(strings("ABC")).toEqual(["ABC"]);
      expect(strings("L3")).toEqual(["L3"]);
      expect(strings("A".repeat(MAX_UNBROKEN_RUN))).toEqual(["A".repeat(MAX_UNBROKEN_RUN)]);
    });

    it("小数・区切りつきの数は、1 かたまりにする", () => {
      expect(strings("1.5倍")).toEqual(["1.5", "倍"]);
      expect(strings("A-1食")).toEqual(["A-1", "食"]);
      expect(strings("50%減")).toEqual(["50%", "減"]);
    });

    it("長い連続（70 字超）は、1 文字ずつ切れる", () => {
      const long = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz0123456789ABCD";
      const length = Array.from(long).length;
      expect(length).toBeGreaterThan(70);
      expect(strings(long)).toHaveLength(length);
    });

    it("上限を 1 字超えると、切れるようになる", () => {
      expect(strings("A".repeat(MAX_UNBROKEN_RUN + 1))).toHaveLength(MAX_UNBROKEN_RUN + 1);
    });
  });

  describe("日本語の禁則", () => {
    it("開き括弧を、行末に残さない（括弧は、あとの文字と一緒に動く）", () => {
      const parts = strings("とろみ剤（小）添付");
      for (const p of parts) expect(p.endsWith("（")).toBe(false);
      expect(parts).toContain("（小）");
    });

    it("句読点・閉じ括弧・長音・小書きかなを、行頭に置かない", () => {
      const parts = strings("特記事項。注意、ゆっくり」とても伸ばーす小さいっ");
      for (const p of parts.slice(1)) {
        expect("。、」ーっ".includes(Array.from(p)[0])).toBe(false);
      }
    });

    it("連続する開き括弧は、すべて次の文字に付く", () => {
      expect(strings("「（注）」食")).toEqual(["「（注）」", "食"]);
    });

    it("丸数字は、前の文字には付かず、単独の 1 文字として切れる", () => {
      expect(strings("冷ます②魚")).toEqual(["冷", "ま", "す", "②", "魚"]);
    });
  });

  it("空白だけの語は、そのまま 1 つで返す", () => {
    expect(strings("   ")).toEqual(["   "]);
  });
});
