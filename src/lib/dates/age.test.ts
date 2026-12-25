import { describe, expect, it } from "vitest";
import { ageOn, formatAge, formatBirthDate } from "./age";

describe("ageOn", () => {
  // 誕生日・年末年始（12/31 と 1/1）は、年齢の数え方の境界を試すために、あえて使う
  it("誕生日の前日までは、まだ年を取っていない。当日に、1 つ取る", () => {
    expect(ageOn("1938-05-01", "2026-04-30")).toBe(87);
    expect(ageOn("1938-05-01", "2026-05-01")).toBe(88);
    expect(ageOn("1938-05-01", "2026-12-31")).toBe(88);
  });

  it("月が違う場合も、正しく数える", () => {
    expect(ageOn("1950-12-31", "2026-01-01")).toBe(75);
    expect(ageOn("1950-01-01", "2026-12-31")).toBe(76);
  });

  it("2 月 29 日生まれは、うるう年でない年は、3 月 1 日に年を取る", () => {
    expect(ageOn("1940-02-29", "2026-02-28")).toBe(85);
    expect(ageOn("1940-02-29", "2026-03-01")).toBe(86);
    expect(ageOn("1940-02-29", "2028-02-29")).toBe(88);
  });

  it("生まれた日は 0 歳。未来の生年月日・空・不正な値は null", () => {
    expect(ageOn("2026-11-21", "2026-11-21")).toBe(0);
    expect(ageOn("2027-01-01", "2026-11-21")).toBeNull();
    expect(ageOn(null, "2026-11-21")).toBeNull();
    expect(ageOn("", "2026-11-21")).toBeNull();
    expect(ageOn("昭和13年", "2026-11-21")).toBeNull();
  });
});

describe("formatAge / formatBirthDate", () => {
  it("年齢と生年月日を、画面の表記にする", () => {
    expect(formatAge("1938-05-01", "2026-11-21")).toBe("88 歳");
    expect(formatAge(null, "2026-11-21")).toBe("—");
    expect(formatBirthDate("1938-05-01")).toBe("1938年5月1日");
    expect(formatBirthDate(null)).toBe("—");
  });
});
