import { describe, expect, it } from "vitest";
import {
  DEFAULT_SERVE_TIMES,
  describeResolvedSlot,
  parseTimeOfDay,
  resolveStaySlot,
  toServeTimes,
  validateServeTimes,
} from "./serve-times";

// 解決の規則は、純関数なので、日付は固定でよい（月末をまたぐ境界を確かめるため、1/31 を使う）
const S = DEFAULT_SERVE_TIMES; // 07:30 / 12:00 / 18:00

describe("resolveStaySlot（DB の private.resolve_stay_slot と同じ規則）", () => {
  it("入所: ちょうどの時刻は、その食事から", () => {
    expect(resolveStaySlot(S, "2031-01-31", "07:30", "start")).toEqual({ date: "2031-01-31", meal: "asa" });
    expect(resolveStaySlot(S, "2031-01-31", "12:00", "start")).toEqual({ date: "2031-01-31", meal: "hiru" });
    expect(resolveStaySlot(S, "2031-01-31", "18:00", "start")).toEqual({ date: "2031-01-31", meal: "yoru" });
  });

  it("入所: 提供時刻を 1 分すぎると、次の食事から。夕食のあとは翌日の朝（月をまたぐ）", () => {
    expect(resolveStaySlot(S, "2031-01-31", "07:31", "start")).toEqual({ date: "2031-01-31", meal: "hiru" });
    expect(resolveStaySlot(S, "2031-01-31", "12:01", "start")).toEqual({ date: "2031-01-31", meal: "yoru" });
    expect(resolveStaySlot(S, "2031-01-31", "18:01", "start")).toEqual({ date: "2031-02-01", meal: "asa" });
    expect(resolveStaySlot(S, "2031-01-31", "00:00", "start")).toEqual({ date: "2031-01-31", meal: "asa" });
  });

  it("退所: ちょうどの時刻は、その食事まで", () => {
    expect(resolveStaySlot(S, "2031-01-31", "07:30", "end")).toEqual({ date: "2031-01-31", meal: "asa" });
    expect(resolveStaySlot(S, "2031-01-31", "12:00", "end")).toEqual({ date: "2031-01-31", meal: "hiru" });
    expect(resolveStaySlot(S, "2031-01-31", "18:00", "end")).toEqual({ date: "2031-01-31", meal: "yoru" });
  });

  it("退所: 朝食の前は、前日の夕まで（月をまたぐ）。夕食のあとは、その日の夕まで", () => {
    expect(resolveStaySlot(S, "2031-03-01", "07:29", "end")).toEqual({ date: "2031-02-28", meal: "yoru" });
    expect(resolveStaySlot(S, "2031-01-31", "23:59", "end")).toEqual({ date: "2031-01-31", meal: "yoru" });
    expect(resolveStaySlot(S, "2031-01-31", "11:59", "end")).toEqual({ date: "2031-01-31", meal: "asa" });
  });

  it("施設ごとの提供時刻で決まる", () => {
    const custom = { asa: "06:00", hiru: "11:30", yoru: "17:00" };
    expect(resolveStaySlot(custom, "2031-01-31", "07:30", "start")).toEqual({ date: "2031-01-31", meal: "hiru" });
    expect(resolveStaySlot(custom, "2031-01-31", "07:30", "end")).toEqual({ date: "2031-01-31", meal: "asa" });
  });
});

describe("parseTimeOfDay", () => {
  it("HH:MM を受け付ける。DB の HH:MM:SS は、HH:MM にそろえる", () => {
    expect(parseTimeOfDay("07:30")).toBe("07:30");
    expect(parseTimeOfDay(" 23:59 ")).toBe("23:59");
    expect(parseTimeOfDay("07:30:00")).toBe("07:30");
  });

  it("正しくない値は、null", () => {
    for (const bad of ["", "7:30", "24:00", "12:60", "12-30", "12:30:30", null, undefined, 1230]) {
      expect(parseTimeOfDay(bad)).toBeNull();
    }
  });
});

describe("validateServeTimes / toServeTimes", () => {
  it("朝 < 昼 < 夕 のときだけ、正しい", () => {
    expect(validateServeTimes(S)).toBeNull();
    expect(validateServeTimes({ asa: "12:00", hiru: "12:00", yoru: "18:00" })).not.toBeNull();
    expect(validateServeTimes({ asa: "07:30", hiru: "18:00", yoru: "12:00" })).not.toBeNull();
  });

  it("DB の行（食事ごと・HH:MM:SS）を、HH:MM にする", () => {
    expect(
      toServeTimes([
        { meal: "yoru", serve_time: "18:00:00" },
        { meal: "asa", serve_time: "07:30:00" },
        { meal: "hiru", serve_time: "12:00:00" },
      ]),
    ).toEqual(S);
  });

  it("行がない食事は、既定値", () => {
    expect(toServeTimes([])).toEqual(DEFAULT_SERVE_TIMES);
    expect(toServeTimes([{ meal: "hiru", serve_time: "12:30:00" }])).toEqual({ ...DEFAULT_SERVE_TIMES, hiru: "12:30" });
  });
});

describe("describeResolvedSlot", () => {
  it("決まった食事を、日付つきで説明する", () => {
    expect(describeResolvedSlot({ date: "2031-02-01", meal: "asa" }, "start")).toBe("2031-02-01（朝から）");
    expect(describeResolvedSlot({ date: "2031-02-01", meal: "yoru" }, "end")).toBe("2031-02-01（夕まで）");
  });
});
