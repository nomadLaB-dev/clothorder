import { describe, expect, it } from "vitest";
import { buildKitchenNotices, pickUnconfirmedResidents, residentLabel } from "./kitchen-notices";

const base = { date: "2026-12-02", today: "2026-12-02", issues: 0, unconfirmed: [] };

const people = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `r${i}`, name: `利用者${i}`, room: 201 + i }));

describe("buildKitchenNotices", () => {
  it("今日で、問題がなければ、何も出さない", () => {
    expect(buildKitchenNotices(base)).toEqual([]);
  });

  it("過去の日・未来の日を、日付つきで知らせる", () => {
    expect(buildKitchenNotices({ ...base, date: "2026-12-01" })).toEqual([
      { tone: "info", text: "過去の日（2026年12月1日（火））を表示しています。" },
    ]);
    expect(buildKitchenNotices({ ...base, date: "2026-12-03" })[0].text).toContain("未来の日（2026年12月3日（木））");
  });

  it("食箋が不完全な人数と、アレルギー未確認の人数を、知らせる", () => {
    const notices = buildKitchenNotices({ ...base, issues: 2, unconfirmed: people(3) });
    expect(notices.map((n) => n.tone)).toEqual(["error", "warn"]);
    expect(notices[0].text).toContain("2 人");
    expect(notices[1].text).toContain("3 人");
  });

  it("画面の並びどおり: 日付 → 食箋不完全 → アレルギー未確認", () => {
    const notices = buildKitchenNotices({ date: "2026-12-05", today: "2026-12-02", issues: 1, unconfirmed: people(1) });
    expect(notices.map((n) => n.tone)).toEqual(["info", "error", "warn"]);
  });

  it("アレルギー未確認の利用者の氏名・部屋を、部屋順のまま添える（人数と一致）", () => {
    const [n] = buildKitchenNotices({ ...base, unconfirmed: people(3) });
    expect(n.residents?.map((r) => r.name)).toEqual(["利用者0", "利用者1", "利用者2"]);
    expect(n.residents).toHaveLength(3);
    expect(n.moreCount).toBe(0);
  });

  it("maxListed を超えたら、氏名は上限まで。残りは moreCount", () => {
    const [n] = buildKitchenNotices({ ...base, unconfirmed: people(20), maxListed: 10 });
    expect(n.text).toContain("20 人");
    expect(n.residents).toHaveLength(10);
    expect(n.moreCount).toBe(10);
  });
});

describe("pickUnconfirmedResidents / residentLabel", () => {
  it("未確認だけを、並びを保って取り出す", () => {
    const rows = [
      { residentId: "a", name: "A", room: 1, allergyStatus: "unconfirmed" },
      { residentId: "b", name: "B", room: 2, allergyStatus: "present" },
      { residentId: "c", name: "C", room: null, allergyStatus: "unconfirmed" },
    ];
    expect(pickUnconfirmedResidents(rows)).toEqual([
      { id: "a", name: "A", room: 1 },
      { id: "c", name: "C", room: null },
    ]);
  });

  it("部屋がなければ、氏名だけ", () => {
    expect(residentLabel({ name: "C", room: null })).toBe("C");
    expect(residentLabel({ name: "A", room: 208 })).toBe("208 A");
  });
});
