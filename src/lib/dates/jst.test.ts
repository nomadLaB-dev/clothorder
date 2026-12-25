import { describe, expect, it } from "vitest";
import { addDays, jstMidnight, parseDateOr, toJstDateString, formatJstTimestamp } from "./jst";

describe("toJstDateString", () => {
  it("UTC の 14:59:59 は、日本時間ではまだ同じ日", () => {
    expect(toJstDateString(new Date("2026-11-20T14:59:59Z"))).toBe("2026-11-20");
  });

  it("UTC の 15:00:00 は、日本時間では翌日の 0:00", () => {
    expect(toJstDateString(new Date("2026-11-20T15:00:00Z"))).toBe("2026-11-21");
  });

  it("年またぎ", () => {
    expect(toJstDateString(new Date("2026-12-31T15:00:00Z"))).toBe("2027-01-01");
  });
});

describe("jstMidnight", () => {
  it("日本時間の 0:00 は、UTC では前日の 15:00", () => {
    expect(jstMidnight("2026-12-10").toISOString()).toBe("2026-12-09T15:00:00.000Z");
  });

  it("形式が違う日付は例外", () => {
    expect(() => jstMidnight("2026/12/10")).toThrow(RangeError);
    expect(() => jstMidnight("2026-1-1")).toThrow(RangeError);
    expect(() => jstMidnight("")).toThrow(RangeError);
  });

  it("存在しない日付は例外", () => {
    expect(() => jstMidnight("2026-02-30")).toThrow(RangeError);
    expect(() => jstMidnight("2026-13-01")).toThrow(RangeError);
  });

  it("うるう日", () => {
    expect(jstMidnight("2028-02-29").toISOString()).toBe("2028-02-28T15:00:00.000Z");
    expect(() => jstMidnight("2027-02-29")).toThrow(RangeError);
  });
});

describe("addDays", () => {
  it("日付を、前後にずらす", () => {
    expect(addDays("2026-12-10", 1)).toBe("2026-12-11");
    expect(addDays("2026-12-10", -1)).toBe("2026-12-09");
  });

  it("月・年をまたぐ", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("parseDateOr", () => {
  it("正しい日付は、そのまま返す", () => {
    expect(parseDateOr("2026-12-10", "2026-01-01")).toBe("2026-12-10");
  });

  it("正しくない値は、fallback を返す", () => {
    expect(parseDateOr("2026-02-30", "2026-01-01")).toBe("2026-01-01");
    expect(parseDateOr("abc", "2026-01-01")).toBe("2026-01-01");
    expect(parseDateOr(undefined, "2026-01-01")).toBe("2026-01-01");
    expect(parseDateOr(["2026-12-10"], "2026-01-01")).toBe("2026-01-01");
  });
});

describe("formatJstTimestamp", () => {
  it("日本時間の「YYYY-MM-DD HH:mm:ss」にする", () => {
    expect(formatJstTimestamp("2026-12-17T00:30:05.000Z")).toBe("2026-12-17 09:30:05");
    expect(formatJstTimestamp("2026-12-16T15:00:00Z")).toBe("2026-12-17 00:00:00");
  });

  it("空・不正な値は、空文字", () => {
    expect(formatJstTimestamp(null)).toBe("");
    expect(formatJstTimestamp(undefined)).toBe("");
    expect(formatJstTimestamp("not a date")).toBe("");
  });
});
