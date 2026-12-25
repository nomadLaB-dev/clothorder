import { describe, expect, it } from "vitest";
import { addDays, toJstDateString } from "@/lib/dates/jst";
import { checksStay, describeStayViolation, hasMealsFrom, isWithinStay, type StayPeriod } from "./stay";

// 日付は、今日からの相対日付にする（README の「テストの日付の決め方」）。
// 入所は 30 日前の朝から、最後の食事は 5 日後の朝
const today = toJstDateString();
const d = (n: number) => addDays(today, n);
const left: StayPeriod = { start_date: d(-30), start_meal: "asa", end_date: d(5), end_meal: "asa" };
const open: StayPeriod = { start_date: d(-30), start_meal: "asa", end_date: null, end_meal: null };

describe("isWithinStay", () => {
  it("最後の食事までは、入所期間の中", () => {
    expect(isWithinStay([left], { date: d(5), meal: "asa" }, null)).toBe(true);
    expect(isWithinStay([left], { date: d(-30), meal: "asa" }, null)).toBe(true);
  });

  it("最後の食事のあとは、外（同じ日の昼・夕、翌日）", () => {
    expect(isWithinStay([left], { date: d(5), meal: "hiru" }, null)).toBe(false);
    expect(isWithinStay([left], { date: d(5), meal: "yoru" }, null)).toBe(false);
    expect(isWithinStay([left], { date: d(6), meal: "asa" }, null)).toBe(false);
  });

  it("入所の最初の食事より前は、外", () => {
    expect(isWithinStay([{ ...left, start_date: d(10), start_meal: "hiru" }], { date: d(10), meal: "asa" }, null)).toBe(false);
    expect(isWithinStay([{ ...left, start_date: d(10), start_meal: "hiru", end_date: null, end_meal: null }], { date: d(10), meal: "hiru" }, null)).toBe(true);
  });

  it("範囲は、全体が収まらなければ、外", () => {
    expect(isWithinStay([left], { date: d(4), meal: "asa" }, { date: d(5), meal: "asa" })).toBe(true);
    expect(isWithinStay([left], { date: d(4), meal: "asa" }, { date: d(5), meal: "hiru" })).toBe(false);
  });

  it("入所中（終わりなし）は、先の食事も中", () => {
    expect(isWithinStay([open], { date: d(300), meal: "yoru" }, null)).toBe(true);
  });

  it("入所期間が複数あるときは、どれか 1 つに収まればよい。期間のすきまは、外", () => {
    const first: StayPeriod = { start_date: d(-100), start_meal: "asa", end_date: d(-50), end_meal: "yoru" };
    const second: StayPeriod = { start_date: d(-10), start_meal: "hiru", end_date: null, end_meal: null };
    expect(isWithinStay([first, second], { date: d(-70), meal: "asa" }, null)).toBe(true);
    expect(isWithinStay([first, second], { date: d(-20), meal: "asa" }, null)).toBe(false);
    expect(isWithinStay([first, second], { date: d(-60), meal: "asa" }, { date: d(0), meal: "asa" })).toBe(false);
  });
});

describe("describeStayViolation", () => {
  it("中なら null", () => {
    expect(describeStayViolation([left], { date: d(5), meal: "asa" }, null)).toBeNull();
  });

  it("退所後は、最後の提供を伝える", () => {
    const msg = describeStayViolation([left], { date: d(5), meal: "yoru" }, null);
    expect(msg).toMatch(/^退所後の食事は、変更できません（最後の提供は、\d+月\d+日の朝食です）。$/);
  });

  it("入所前は、入所の最初の食事を伝える", () => {
    const msg = describeStayViolation(
      [{ start_date: d(10), start_meal: "hiru", end_date: null, end_meal: null }],
      { date: d(10), meal: "asa" },
      null,
    );
    expect(msg).toMatch(/^入所前の食事は、変更できません（入所は、\d+月\d+日の昼食からです）。$/);
  });

  it("入所の記録がなければ、そう伝える", () => {
    expect(describeStayViolation([], { date: d(1), meal: "asa" }, null)).toContain("入所の記録がありません");
  });
});

describe("hasMealsFrom（依頼の画面に、退所済みの利用者を出さない）", () => {
  it("入所中・今日が最後の日・入所前は、まだ食事がある", () => {
    expect(hasMealsFrom([open], today)).toBe(true);
    expect(hasMealsFrom([{ ...left, end_date: today }], today)).toBe(true);
    expect(hasMealsFrom([{ start_date: d(10), start_meal: "asa", end_date: null, end_meal: null }], today)).toBe(true);
  });

  it("昨日までに退所した利用者は、もう食事がない。入所の記録がない利用者も、ない", () => {
    expect(hasMealsFrom([{ ...left, end_date: d(-1) }], today)).toBe(false);
    expect(hasMealsFrom([], today)).toBe(false);
  });
});

describe("checksStay", () => {
  it("食事の変更の 4 種類だけが、対象。DB の private.apply_request と同じ", () => {
    expect(checksStay("diet_change")).toBe(true);
    expect(checksStay("temporary_change")).toBe(true);
    expect(checksStay("cancellation")).toBe(true);
    expect(checksStay("resume")).toBe(true);
    expect(checksStay("admission")).toBe(false);
    expect(checksStay("discharge")).toBe(false);
    expect(checksStay("allergy_change")).toBe(false);
  });
});
