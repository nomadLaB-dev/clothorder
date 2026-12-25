import { describe, expect, it } from "vitest";
import {
  describeSnackException,
  describeSnackMask,
  isoWeekday,
  maskHasWeekday,
  describeSnackSetting,
  pickExceptionForDate,
  pickSettingForDate,
  snackOn,
  sortSettingsNewestFirst,
  type SnackExceptionLike,
  type SnackSettingLike,
} from "./resolve";

// 曜日のビット: 月 = 1 … 日 = 64
const ALL = 127;
const NONE = 0;
const MON = 1;
const TUE = 2;
const THU = 8;
const SAT = 32;

const setting = (id: string, valid_from: string, enabled: boolean | number): SnackSettingLike => ({
  id,
  valid_from,
  weekday_mask: enabled === true ? ALL : enabled === false ? NONE : enabled,
  created_at: `${valid_from}T00:00:00Z`,
});
const exception = (
  id: string,
  start_date: string,
  end_date: string,
  enabled: boolean | number,
  created_at: string,
): SnackExceptionLike => ({
  id,
  start_date,
  end_date,
  weekday_mask: enabled === true ? ALL : enabled === false ? NONE : enabled,
  created_at,
});

describe("sortSettingsNewestFirst / pickSettingForDate", () => {
  const settings = [setting("a", "2026-12-01", true), setting("b", "2026-12-20", false)];

  it("新しい版が先頭", () => {
    expect(sortSettingsNewestFirst(settings).map((s) => s.id)).toEqual(["b", "a"]);
  });

  it("その日に有効な、最新の版を選ぶ", () => {
    expect(pickSettingForDate(settings, "2026-11-30")).toBeNull();
    expect(pickSettingForDate(settings, "2026-12-01")?.id).toBe("a");
    expect(pickSettingForDate(settings, "2026-12-19")?.id).toBe("a");
    expect(pickSettingForDate(settings, "2026-12-20")?.id).toBe("b");
  });
});

describe("pickExceptionForDate", () => {
  const ex = [
    exception("x", "2026-12-03", "2026-12-05", false, "2026-12-01T00:00:00Z"),
    exception("y", "2026-12-05", "2026-12-06", true, "2026-12-02T00:00:00Z"),
  ];

  it("期間（両端を含む）にかかるものだけ", () => {
    expect(pickExceptionForDate(ex, "2026-12-02")).toBeNull();
    expect(pickExceptionForDate(ex, "2026-12-03")?.id).toBe("x");
    expect(pickExceptionForDate(ex, "2026-12-06")?.id).toBe("y");
    expect(pickExceptionForDate(ex, "2026-12-07")).toBeNull();
  });

  it("重なるときは、最新に作ったものが勝つ", () => {
    expect(pickExceptionForDate(ex, "2026-12-05")?.id).toBe("y");
  });
});

describe("snackOn（DB の snack_plan と同じ規則）", () => {
  const settings = [setting("a", "2026-12-01", true)];
  const ex = [exception("x", "2026-12-03", "2026-12-05", false, "2026-12-01T00:00:00Z")];

  it("期間限定が、基本より優先される", () => {
    expect(snackOn(settings, ex, "2026-12-02")).toBe(true);
    expect(snackOn(settings, ex, "2026-12-04")).toBe(false);
    expect(snackOn(settings, ex, "2026-12-06")).toBe(true);
  });

  it("設定がなければ、なし", () => {
    expect(snackOn([], [], "2026-12-01")).toBe(false);
    expect(snackOn(settings, [], "2026-11-30")).toBe(false);
  });
});

describe("曜日ごとの あり/なし", () => {
  it("isoWeekday: 月 = 1 … 日 = 7", () => {
    expect(isoWeekday("2026-12-07")).toBe(1); // 月
    expect(isoWeekday("2026-12-01")).toBe(2); // 火
    expect(isoWeekday("2026-12-06")).toBe(7); // 日
    expect(isoWeekday("2026-12-31")).toBe(4); // 木（月末）
  });

  it("maskHasWeekday", () => {
    expect(maskHasWeekday(TUE | THU, 2)).toBe(true);
    expect(maskHasWeekday(TUE | THU, 4)).toBe(true);
    expect(maskHasWeekday(TUE | THU, 3)).toBe(false);
    expect(maskHasWeekday(NONE, 1)).toBe(false);
    expect(maskHasWeekday(ALL, 7)).toBe(true);
  });

  it("基本のおやつ: あり の曜日だけ、あり", () => {
    const settings = [setting("a", "2026-12-01", TUE | THU)];
    expect(snackOn(settings, [], "2026-12-01")).toBe(true); // 火
    expect(snackOn(settings, [], "2026-12-02")).toBe(false); // 水
    expect(snackOn(settings, [], "2026-12-03")).toBe(true); // 木
  });

  it("期間限定: その期間は、期間限定の曜日が、全部を決める（基本には、戻らない）", () => {
    const settings = [setting("a", "2026-12-01", ALL)];
    const ex = [exception("x", "2026-12-07", "2026-12-13", MON | SAT, "2026-12-01T00:00:00Z")];
    expect(snackOn(settings, ex, "2026-12-07")).toBe(true); // 月: あり
    expect(snackOn(settings, ex, "2026-12-08")).toBe(false); // 火: 基本は あり でも、期間中は なし
    expect(snackOn(settings, ex, "2026-12-12")).toBe(true); // 土: あり
    expect(snackOn(settings, ex, "2026-12-14")).toBe(true); // 期間のあと: 基本に戻る
  });

  it("describeSnackMask", () => {
    expect(describeSnackMask(ALL)).toBe("毎日あり");
    expect(describeSnackMask(NONE)).toBe("なし");
    expect(describeSnackMask(TUE | THU)).toBe("火・木曜だけ あり");
  });
});

describe("describe", () => {
  it("基本のおやつの版", () => {
    expect(describeSnackSetting({ valid_from: "2026-12-10", weekday_mask: ALL })).toBe("12月10日から 毎日あり");
    expect(describeSnackSetting({ valid_from: "2026-12-10", weekday_mask: MON | TUE })).toBe("12月10日から 月・火曜だけ あり");
  });
  it("期間限定", () => {
    expect(describeSnackException({ start_date: "2026-12-03", end_date: "2026-12-05", weekday_mask: NONE })).toBe("12月3日〜12月5日 なし");
    expect(describeSnackException({ start_date: "2026-12-03", end_date: "2026-12-03", weekday_mask: ALL })).toBe("12月3日 毎日あり");
  });
});
