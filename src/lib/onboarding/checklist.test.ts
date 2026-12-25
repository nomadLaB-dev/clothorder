import { describe, expect, it } from "vitest";
import { buildOnboarding, countMissingPortions, isOnboardingComplete, type OnboardingInput } from "./checklist";

const base: OnboardingInput = {
  facilityName: "サンプル施設",
  kitchenName: "サンプル厨房",
  activeStaffCount: 2,
  activeAccountRoles: ["owner", "facility", "kitchen"],
  riceCookingIds: ["c1", "c2"],
  portionIds: ["p1", "p2"],
  staplePairs: [
    { cookingId: "c1", portionId: "p1" },
    { cookingId: "c1", portionId: "p2" },
    { cookingId: "c2", portionId: "p1" },
    { cookingId: "c2", portionId: "p2" },
  ],
  residentCount: 1,
};

const find = (input: OnboardingInput, key: string) => buildOnboarding(input).find((i) => i.key === key)!;

describe("はじめの設定チェックリスト", () => {
  it("すべて済んでいれば、完了になる", () => {
    expect(isOnboardingComplete(buildOnboarding(base))).toBe(true);
  });

  it("施設名か厨房名のどちらかが空（空白だけ含む）なら、未完了", () => {
    expect(find({ ...base, facilityName: null }, "names").done).toBe(false);
    expect(find({ ...base, kitchenName: "  " }, "names").done).toBe(false);
  });

  it("提供量が未設定の組み合わせを数える（米を使う炊き方 × 量）", () => {
    const partial = { ...base, staplePairs: base.staplePairs.slice(0, 3) };
    expect(countMissingPortions(partial)).toBe(1);
    const item = find(partial, "portions");
    expect(item.done).toBe(false);
    expect(item.detail).toContain("1 件");
  });

  it("炊き方や量が 1 つもなければ、提供量は完了にしない", () => {
    expect(find({ ...base, riceCookingIds: [], staplePairs: [] }, "portions").done).toBe(false);
    expect(find({ ...base, portionIds: [], staplePairs: [] }, "portions").done).toBe(false);
  });

  it("無効なアカウントは数えない（呼び出し側が、有効なものだけ渡す）— 施設・厨房の両方が必要", () => {
    expect(find({ ...base, activeAccountRoles: ["owner", "facility"] }, "accounts").done).toBe(false);
    expect(find({ ...base, activeAccountRoles: ["owner", "facility"] }, "accounts").detail).toBe("厨房のアカウントがありません。");
    expect(find({ ...base, activeAccountRoles: ["owner"] }, "accounts").detail).toContain("介護施設");
  });

  it("職員・利用者が 0 人なら、未完了", () => {
    expect(find({ ...base, activeStaffCount: 0 }, "staff").done).toBe(false);
    expect(find({ ...base, residentCount: 0 }, "residents").done).toBe(false);
  });
});
