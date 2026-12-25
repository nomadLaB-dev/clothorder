import { describe, expect, it } from "vitest";
import { parseDeadlineSettingsForm, toDeadlineSettings } from "./deadline-settings";

function fd(entries: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

const ok = { deadline_days_first: "5", deadline_days_second: "2", deadline_hour: "15" };

describe("parseDeadlineSettingsForm", () => {
  it("正しい入力を受け付ける（現行の既定値）", () => {
    expect(parseDeadlineSettingsForm(fd(ok))).toEqual({
      ok: true,
      value: { p_days_first: 5, p_days_second: 2, p_hour: 15 },
    });
  });

  it("前後の空白は無視する", () => {
    const r = parseDeadlineSettingsForm(fd({ deadline_days_first: " 7 ", deadline_days_second: " 3", deadline_hour: "9 " }));
    expect(r).toEqual({ ok: true, value: { p_days_first: 7, p_days_second: 3, p_hour: 9 } });
  });

  it("境界の値を受け付ける（日数 0〜14、時刻 0〜23）", () => {
    expect(parseDeadlineSettingsForm(fd({ deadline_days_first: "14", deadline_days_second: "0", deadline_hour: "0" })).ok).toBe(true);
    expect(parseDeadlineSettingsForm(fd({ deadline_days_first: "1", deadline_days_second: "0", deadline_hour: "23" })).ok).toBe(true);
  });

  it.each([
    ["1 段目が空", { deadline_days_first: "" }],
    ["1 段目が 15（範囲外）", { deadline_days_first: "15" }],
    ["1 段目が小数", { deadline_days_first: "5.5" }],
    ["1 段目が負", { deadline_days_first: "-1" }],
    ["1 段目が文字", { deadline_days_first: "abc" }],
    ["1 段目が指数表記", { deadline_days_first: "1e1" }],
    ["2 段目が負", { deadline_days_second: "-1" }],
    ["2 段目が小数", { deadline_days_second: "1.5" }],
    ["2 段目が空", { deadline_days_second: "" }],
    ["2 段目が 1 段目と同じ", { deadline_days_second: "5" }],
    ["2 段目が 1 段目より大きい", { deadline_days_second: "6" }],
    ["時刻が 24（範囲外）", { deadline_hour: "24" }],
    ["時刻が負", { deadline_hour: "-1" }],
    ["時刻が分つき", { deadline_hour: "15:30" }],
    ["時刻が小数", { deadline_hour: "15.5" }],
    ["時刻が空", { deadline_hour: "" }],
  ])("受け付けない: %s", (_name, override) => {
    const r = parseDeadlineSettingsForm(fd({ ...ok, ...override }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBeTruthy();
  });

  it("空の FormData は受け付けない", () => {
    expect(parseDeadlineSettingsForm(new FormData()).ok).toBe(false);
  });

  it("2 段目 ≥ 1 段目のメッセージは、直し方が分かる", () => {
    const r = parseDeadlineSettingsForm(fd({ ...ok, deadline_days_second: "5" }));
    expect(r).toEqual({ ok: false, error: "2 段目の日数は、1 段目の日数より小さくしてください。" });
  });
});

describe("toDeadlineSettings", () => {
  it("DB の行（段ごと）を、判定に使う形にする", () => {
    expect(
      toDeadlineSettings([
        { stage: 2, days_before: 3, hour: 10 },
        { stage: 1, days_before: 7, hour: 9 },
      ]),
    ).toEqual({ daysFirst: 7, daysSecond: 3, hourFirst: 9, hourSecond: 10 });
  });

  it("行がない段は、既定値", () => {
    expect(toDeadlineSettings([])).toEqual({ daysFirst: 5, daysSecond: 2, hourFirst: 15, hourSecond: 15 });
    expect(toDeadlineSettings([{ stage: 1, days_before: 7, hour: 9 }])).toEqual({
      daysFirst: 7,
      daysSecond: 2,
      hourFirst: 9,
      hourSecond: 15,
    });
  });
});
