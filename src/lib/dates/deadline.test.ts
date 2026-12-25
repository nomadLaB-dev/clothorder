import { describe, expect, it } from "vitest";
import {
  DEFAULT_DEADLINE_SETTINGS,
  checkRequestDeadline,
  daysBeforeLabel,
  deadlineMessage,
  isPastTargetDate,
  type DeadlineSettings,
} from "./deadline";
import { addDays, toJstDateString } from "./jst";

// 対象日 2026-12-10 の場合（既定の設定: 5 日前・2 日前・15 時）
//   5 日前 15:00 JST = 2026-12-05 15:00 JST = 2026-12-05T06:00:00Z
//   2 日前 15:00 JST = 2026-12-08 15:00 JST = 2026-12-08T06:00:00Z
const TARGET = "2026-12-10";
const CUTOFF_FIRST = "2026-12-05T06:00:00.000Z";
const CUTOFF_SECOND = "2026-12-08T06:00:00.000Z";

describe("checkRequestDeadline（既定の設定: 5 日前・2 日前・15 時）", () => {
  it("設定を渡さなければ、既定の設定（5・2・15）で判定する", () => {
    expect(DEFAULT_DEADLINE_SETTINGS).toEqual({ daysFirst: 5, daysSecond: 2, hourFirst: 15, hourSecond: 15 });
    const at = new Date("2026-12-06T00:00:00Z");
    expect(checkRequestDeadline(TARGET, at)).toEqual(checkRequestDeadline(TARGET, at, DEFAULT_DEADLINE_SETTINGS));
  });

  it("締切の時刻を、日本時間の 15:00 で計算する", () => {
    const r = checkRequestDeadline(TARGET, new Date("2026-12-01T00:00:00Z"));
    expect(r.cutoffFirst.toISOString()).toBe(CUTOFF_FIRST);
    expect(r.cutoffSecond.toISOString()).toBe(CUTOFF_SECOND);
  });

  it("余裕があれば normal", () => {
    expect(checkRequestDeadline(TARGET, new Date("2026-12-01T00:00:00Z")).status).toBe("normal");
  });

  it("1 段目の締切ちょうどは、まだ normal", () => {
    expect(checkRequestDeadline(TARGET, new Date(CUTOFF_FIRST)).status).toBe("normal");
  });

  it("1 段目の締切を 1 ミリ秒でも過ぎると past_first", () => {
    const at = new Date(new Date(CUTOFF_FIRST).getTime() + 1);
    expect(checkRequestDeadline(TARGET, at).status).toBe("past_first");
  });

  it("2 段目の締切ちょうどは、まだ past_first", () => {
    expect(checkRequestDeadline(TARGET, new Date(CUTOFF_SECOND)).status).toBe("past_first");
  });

  it("2 段目の締切を 1 ミリ秒でも過ぎると past_second", () => {
    const at = new Date(new Date(CUTOFF_SECOND).getTime() + 1);
    expect(checkRequestDeadline(TARGET, at).status).toBe("past_second");
  });

  it("対象日の当日や、対象日より後に作った依頼は past_second", () => {
    expect(checkRequestDeadline(TARGET, new Date("2026-12-10T00:00:00Z")).status).toBe("past_second");
    expect(checkRequestDeadline(TARGET, new Date("2026-12-20T00:00:00Z")).status).toBe("past_second");
  });

  it("月またぎ（12/01 の依頼の 5 日前は 11/26）", () => {
    const r = checkRequestDeadline("2026-12-01", new Date("2026-11-26T05:59:59Z"));
    expect(r.cutoffFirst.toISOString()).toBe("2026-11-26T06:00:00.000Z");
    expect(r.status).toBe("normal");
  });

  it("不正な日付は例外", () => {
    expect(() => checkRequestDeadline("2026-12-32")).toThrow(RangeError);
  });
});

describe("checkRequestDeadline（設定を変えたとき）", () => {
  // 7 日前・3 日前・9 時（JST）
  //   7 日前 9:00 JST = 2026-12-03 09:00 JST = 2026-12-03T00:00:00Z
  //   3 日前 9:00 JST = 2026-12-07 09:00 JST = 2026-12-07T00:00:00Z
  const custom: DeadlineSettings = { daysFirst: 7, daysSecond: 3, hourFirst: 9, hourSecond: 9 };
  const FIRST = "2026-12-03T00:00:00.000Z";
  const SECOND = "2026-12-07T00:00:00.000Z";
  const plus1 = (iso: string) => new Date(new Date(iso).getTime() + 1);

  it("設定の日数と時刻で、締切を計算する", () => {
    const r = checkRequestDeadline(TARGET, new Date("2026-12-01T00:00:00Z"), custom);
    expect(r.cutoffFirst.toISOString()).toBe(FIRST);
    expect(r.cutoffSecond.toISOString()).toBe(SECOND);
  });

  it("同じ時刻でも、設定が違えば、判定が変わる", () => {
    // 12/04 09:00 JST: 既定（5 日前 15 時 = 12/05）ではまだ間に合う。7 日前 9 時（12/03）は、過ぎている
    const at = new Date("2026-12-04T00:00:00Z");
    expect(checkRequestDeadline(TARGET, at).status).toBe("normal");
    expect(checkRequestDeadline(TARGET, at, custom).status).toBe("past_first");
    // 12/07 12:00 JST: 既定では 2 段目（12/08 15 時）の前。3 日前 9 時の設定では、2 段目を過ぎている
    const third = new Date("2026-12-07T03:00:00Z");
    expect(checkRequestDeadline(TARGET, third).status).toBe("past_first");
    expect(checkRequestDeadline(TARGET, third, custom).status).toBe("past_second");
  });

  it("境界: 締切ちょうどは、まだ間に合う。1 ミリ秒過ぎると、過ぎている", () => {
    expect(checkRequestDeadline(TARGET, new Date(FIRST), custom).status).toBe("normal");
    expect(checkRequestDeadline(TARGET, plus1(FIRST), custom).status).toBe("past_first");
    expect(checkRequestDeadline(TARGET, new Date(SECOND), custom).status).toBe("past_first");
    expect(checkRequestDeadline(TARGET, plus1(SECOND), custom).status).toBe("past_second");
  });

  it("0 日前（当日）は、対象日の設定の時刻が、締切", () => {
    // 2 段目: 当日 12:00 JST = 2026-12-10T03:00:00Z
    const s: DeadlineSettings = { daysFirst: 1, daysSecond: 0, hourFirst: 12, hourSecond: 12 };
    const SECOND_0 = "2026-12-10T03:00:00.000Z";
    expect(checkRequestDeadline(TARGET, new Date(SECOND_0), s).status).toBe("past_first");
    expect(checkRequestDeadline(TARGET, plus1(SECOND_0), s).status).toBe("past_second");
  });

  it("時刻 0 時は、その日の始まり（JST）", () => {
    const s: DeadlineSettings = { daysFirst: 3, daysSecond: 1, hourFirst: 0, hourSecond: 0 };
    // 3 日前 0:00 JST = 2026-12-07 00:00 JST = 2026-12-06T15:00:00Z
    const r = checkRequestDeadline(TARGET, new Date("2026-12-01T00:00:00Z"), s);
    expect(r.cutoffFirst.toISOString()).toBe("2026-12-06T15:00:00.000Z");
  });

  it("別の設定の影響を受けない（引数だけで決まる）", () => {
    const at = new Date("2026-12-04T00:00:00Z");
    checkRequestDeadline(TARGET, at, custom);
    expect(checkRequestDeadline(TARGET, at).status).toBe("normal");
  });
});

describe("deadlineMessage / daysBeforeLabel", () => {
  it("警告の文言に、設定の日数が出る", () => {
    const s: DeadlineSettings = { daysFirst: 7, daysSecond: 3, hourFirst: 9, hourSecond: 9 };
    expect(deadlineMessage("past_first", s)).toContain("7日前");
    expect(deadlineMessage("past_second", s)).toContain("3日前");
    expect(deadlineMessage("past_first", s)).not.toContain("5日前");
    expect(deadlineMessage("past_second", s)).not.toContain("2日前");
  });

  it("既定の設定では、これまでの文言", () => {
    expect(deadlineMessage("past_first", DEFAULT_DEADLINE_SETTINGS)).toBe(
      "変更可能な5日前を過ぎています。変更を受け付けられない可能性があります。",
    );
    expect(deadlineMessage("past_second", DEFAULT_DEADLINE_SETTINGS)).toBe(
      "2日前を過ぎています。変更を受け付けられない可能性が高いです。",
    );
  });

  it("0 日は「当日」", () => {
    expect(daysBeforeLabel(0)).toBe("当日");
    expect(daysBeforeLabel(1)).toBe("1日前");
  });
});

describe("isPastTargetDate（対象日が今日より前か）", () => {
  it("12/3 に、11/20 開始の依頼は、過去日", () => {
    expect(isPastTargetDate("2026-11-20", new Date("2026-12-03T01:00:00.000Z"))).toBe(true);
  });

  it("昨日は過去日、当日と翌日は過去日ではない", () => {
    const at = new Date("2026-12-03T01:00:00.000Z"); // JST 12/3 10:00
    expect(isPastTargetDate("2026-12-02", at)).toBe(true);
    expect(isPastTargetDate("2026-12-03", at)).toBe(false);
    expect(isPastTargetDate("2026-12-04", at)).toBe(false);
  });

  it("日付の切り替わりは JST 0 時（UTC の日付ではない）", () => {
    // UTC 12/2 14:59:59 = JST 12/2 23:59:59 → まだ 12/2
    expect(isPastTargetDate("2026-12-02", new Date("2026-12-02T14:59:59.999Z"))).toBe(false);
    // UTC 12/2 15:00:00 = JST 12/3 0:00 → 12/2 は過去日
    expect(isPastTargetDate("2026-12-02", new Date("2026-12-02T15:00:00.000Z"))).toBe(true);
  });

  it("当日の対象日は、過去日ではないので、締切の警告（past_second）つきで受け付ける", () => {
    const at = new Date("2026-12-03T01:00:00.000Z");
    expect(isPastTargetDate("2026-12-03", at)).toBe(false);
    expect(checkRequestDeadline("2026-12-03", at).status).toBe("past_second");
  });

  it("不正な日付は RangeError", () => {
    expect(() => isPastTargetDate("2026-02-30")).toThrow(RangeError);
  });
});

// at を渡さない（既定の時計を使う）経路。サーバーアクション（requests/actions.ts）が、実際に通る経路。
// 日付は、今日からの相対で作る（固定の日付だと、時間が経つと、結果が変わる）。
// 「今日そのもの」は、判定しない。JST の 0 時をまたぐ瞬間に、結果が変わるため。
// 前日・翌日・30 日後なら、判定の途中でまたいでも、結果は変わらない。
describe("既定の時計（at を渡さない）", () => {
  it("昨日は過去日、明日は過去日ではない", () => {
    const today = toJstDateString();
    expect(isPastTargetDate(addDays(today, -1))).toBe(true);
    expect(isPastTargetDate(addDays(today, 1))).toBe(false);
  });

  it("30 日先は、まだ間に合う（normal）。昨日は、2 段目の締切も過ぎている（past_second）", () => {
    const today = toJstDateString();
    expect(checkRequestDeadline(addDays(today, 30)).status).toBe("normal");
    expect(checkRequestDeadline(addDays(today, -1)).status).toBe("past_second");
  });
});
