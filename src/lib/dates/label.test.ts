import { describe, expect, it } from "vitest";
import { dateLabel } from "./label";

describe("dateLabel", () => {
  it("年月日と曜日を、日本語で表す", () => {
    expect(dateLabel("2026-12-02")).toBe("2026年12月2日（水）");
    // 1/1 は、月・日が 1 桁のときの表記を確かめるために、あえて使う
    expect(dateLabel("2026-01-01")).toBe("2026年1月1日（木）");
  });

  it("月・日の 0 埋めはしない", () => {
    expect(dateLabel("2027-03-09")).toBe("2027年3月9日（火）");
  });

  it("曜日は、UTC ではなく、その日付そのもので決まる（日曜〜土曜）", () => {
    const labels = ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"].map(
      (d) => dateLabel(d).slice(-3),
    );
    expect(labels).toEqual(["（日）", "（月）", "（火）", "（水）", "（木）", "（金）", "（土）"]);
  });
});
