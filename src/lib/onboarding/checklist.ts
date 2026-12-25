/**
 * 「はじめの設定」チェックリスト（システム管理者向け）。
 * 完了かどうかは、保存済みのデータから、毎回、計算する（別の「完了フラグ」は持たない。
 * フラグだと、あとでデータを消したときに、実態とずれる）。
 */

export interface OnboardingInput {
  facilityName: string | null;
  kitchenName: string | null;
  /** 有効な職員の人数 */
  activeStaffCount: number;
  /** 有効なアカウントのロール */
  activeAccountRoles: readonly string[];
  /** 米を使う炊き方（有効なもの）の id */
  riceCookingIds: readonly string[];
  /** 有効な量の id */
  portionIds: readonly string[];
  /** 提供量（g）が設定されている「炊き方 × 量」 */
  staplePairs: readonly { cookingId: string; portionId: string }[];
  /** 利用者（登録済み）の人数 */
  residentCount: number;
}

export interface OnboardingItem {
  key: "names" | "portions" | "staff" | "accounts" | "residents";
  title: string;
  detail: string;
  href: string;
  done: boolean;
}

/** 米を使う有効な炊き方 × 有効な量の、提供量（g）が、まだ設定されていない組み合わせの数 */
export function countMissingPortions(input: Pick<OnboardingInput, "riceCookingIds" | "portionIds" | "staplePairs">): number {
  const have = new Set(input.staplePairs.map((p) => `${p.cookingId}:${p.portionId}`));
  let missing = 0;
  for (const c of input.riceCookingIds) {
    for (const p of input.portionIds) {
      if (!have.has(`${c}:${p}`)) missing += 1;
    }
  }
  return missing;
}

export function buildOnboarding(input: OnboardingInput): OnboardingItem[] {
  const missing = countMissingPortions(input);
  const roles = new Set(input.activeAccountRoles);
  const hasFacility = roles.has("facility");
  const hasKitchen = roles.has("kitchen");

  return [
    {
      key: "names",
      title: "施設名と厨房名を設定する",
      detail: "通知の文面などに使います。",
      href: "/settings",
      done: Boolean(input.facilityName?.trim()) && Boolean(input.kitchenName?.trim()),
    },
    {
      key: "portions",
      title: "主食の提供量（g）を設定する",
      detail:
        missing > 0
          ? `炊き方と量の組み合わせのうち、${missing} 件が未設定です。`
          : "すべての組み合わせが設定済みです。",
      href: "/masters#sec-staple",
      done: missing === 0 && input.riceCookingIds.length > 0 && input.portionIds.length > 0,
    },
    {
      key: "staff",
      title: "職員を登録する",
      detail: "依頼を出した人（依頼元）として選べるようになります。",
      href: "/staff",
      done: input.activeStaffCount > 0,
    },
    {
      key: "accounts",
      title: "介護施設と厨房のアカウントを作る",
      detail: [
        hasFacility ? null : "介護施設のアカウントがありません。",
        hasKitchen ? null : "厨房のアカウントがありません。",
      ]
        .filter(Boolean)
        .join("") || "どちらも作成済みです。",
      href: "/accounts",
      done: hasFacility && hasKitchen,
    },
    {
      key: "residents",
      title: "利用者を登録する",
      detail: "入所の登録から、食箋まで続けて入力できます。",
      href: "/residents",
      done: input.residentCount > 0,
    },
  ];
}

export function isOnboardingComplete(items: readonly OnboardingItem[]): boolean {
  return items.every((i) => i.done);
}
