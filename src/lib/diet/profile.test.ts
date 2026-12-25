import { describe, expect, it } from "vitest";
import { pickProfileForDate, sortVersionsNewestFirst } from "./profile";

const v = (valid_from: string, valid_from_meal: "asa" | "hiru" | "yoru" = "asa", id = valid_from) => ({
  id,
  valid_from,
  valid_from_meal,
});

describe("pickProfileForDate", () => {
  const versions = [v("2026-12-01"), v("2026-12-10"), v("2027-01-05")];

  it("指定日に始まっている、一番新しい版を選ぶ", () => {
    expect(pickProfileForDate(versions, "2026-12-09")?.id).toBe("2026-12-01");
    expect(pickProfileForDate(versions, "2026-12-10")?.id).toBe("2026-12-10");
    expect(pickProfileForDate(versions, "2027-02-01")?.id).toBe("2027-01-05");
  });

  it("どの版も始まっていなければ、一番古い版を選ぶ", () => {
    expect(pickProfileForDate(versions, "2026-11-01")?.id).toBe("2026-12-01");
  });

  it("版がなければ null", () => {
    expect(pickProfileForDate([], "2026-12-01")).toBeNull();
  });

  it("入力の並び順に依存しない", () => {
    const shuffled = [versions[2], versions[0], versions[1]];
    expect(pickProfileForDate(shuffled, "2026-12-20")?.id).toBe("2026-12-10");
  });
});

describe("sortVersionsNewestFirst", () => {
  it("同じ日は、夕 > 昼 > 朝 の順（開始が遅いほうが新しい）", () => {
    const sorted = sortVersionsNewestFirst([
      v("2026-12-10", "asa", "a"),
      v("2026-12-10", "yoru", "y"),
      v("2026-12-10", "hiru", "h"),
    ]);
    expect(sorted.map((x) => x.id)).toEqual(["y", "h", "a"]);
  });

  it("元の配列を変更しない", () => {
    const input = [v("2026-12-01"), v("2026-12-10")];
    sortVersionsNewestFirst(input);
    expect(input[0].valid_from).toBe("2026-12-01");
  });
});
