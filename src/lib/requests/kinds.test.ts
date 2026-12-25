import { describe, expect, it } from "vitest";
import {
  ENTRY_KINDS,
  REQUEST_KINDS,
  REQUEST_KIND_LABELS,
  REQUIRES_APPROVAL,
  describeRequestPeriod,
  isRequestKind,
  rejectsPastTarget,
  requestTargetDate,
  requiresApproval,
} from "./kinds";

describe("request kinds", () => {
  it("全ての種類に、表示名がある", () => {
    for (const k of REQUEST_KINDS) expect(REQUEST_KIND_LABELS[k]).toBeTruthy();
  });

  it("依頼入力の画面（ENTRY_KINDS）には、承認が必要な 5 種類だけを含める", () => {
    expect(ENTRY_KINDS).toEqual(["diet_change", "temporary_change", "snack_change", "cancellation", "resume"]);
    for (const k of ENTRY_KINDS) expect(requiresApproval(k)).toBe(true);
    expect(ENTRY_KINDS).not.toContain("admission");
    expect(ENTRY_KINDS).not.toContain("discharge");
    expect(ENTRY_KINDS).not.toContain("allergy_change");
  });

  it("isRequestKind", () => {
    expect(isRequestKind("cancellation")).toBe(true);
    expect(isRequestKind("hack")).toBe(false);
    expect(isRequestKind(undefined)).toBe(false);
  });
});

describe("describeRequestPeriod", () => {
  const base = { start_date: null, start_meal: null, end_date: null, end_meal: null } as const;

  it("入所・基本食箋の変更: 開始の食事から", () => {
    expect(describeRequestPeriod({ ...base, kind: "admission", start_date: "2026-12-01", start_meal: "hiru" })).toBe("2026-12-01（昼から）");
    expect(describeRequestPeriod({ ...base, kind: "diet_change", start_date: "2026-12-10", start_meal: "asa" })).toBe("2026-12-10（朝から）");
  });

  it("退所: 最後の食事まで", () => {
    expect(describeRequestPeriod({ ...base, kind: "discharge", end_date: "2026-12-22", end_meal: "yoru" })).toBe("2026-12-22（夕まで）");
  });

  it("欠食: 終了未定は、未定と出す", () => {
    expect(
      describeRequestPeriod({ ...base, kind: "cancellation", start_date: "2026-12-20", start_meal: "asa" }),
    ).toBe("2026-12-20（朝から） 〜 未定（このまま続く）");
    expect(
      describeRequestPeriod({ ...base, kind: "cancellation", start_date: "2026-12-03", start_meal: "hiru", end_date: "2026-12-04", end_meal: "asa" }),
    ).toBe("2026-12-03（昼から） 〜 2026-12-04（朝まで）");
  });

  it("アレルギーの変更: 承認されたときから", () => {
    expect(describeRequestPeriod({ ...base, kind: "allergy_change" })).toBe("承認されたときから");
  });

  it("おやつの変更: 日単位（食事は、出さない）。終了日なしは、ずっと", () => {
    expect(describeRequestPeriod({ ...base, kind: "snack_change", start_date: "2026-12-20" })).toBe("2026-12-20 から");
    expect(describeRequestPeriod({ ...base, kind: "snack_change", start_date: "2026-12-20", end_date: "2026-12-22" })).toBe("2026-12-20 〜 2026-12-22（期間限定）");
  });

  it("再開: 欠食の最後の食事と、その次から再開", () => {
    expect(describeRequestPeriod({ ...base, kind: "resume", end_date: "2027-02-10", end_meal: "yoru" })).toContain("2027-02-10（夕まで）欠食");
  });
});

describe("requiresApproval（承認が要る種類）", () => {
  it("承認が要るのは、食事の形態の変更（基本食箋・期間限定）、食事停止（欠食・再開）、おやつの変更だけ", () => {
    const required = REQUEST_KINDS.filter((k) => requiresApproval(k));
    expect([...required].sort()).toEqual(["cancellation", "diet_change", "resume", "snack_change", "temporary_change"]);
  });

  it("入所・退所・アレルギーの変更は、承認なし（すぐ反映して、通知する）", () => {
    expect(requiresApproval("admission")).toBe(false);
    expect(requiresApproval("discharge")).toBe(false);
    expect(requiresApproval("allergy_change")).toBe(false);
  });

  it("すべての種類について、決まっている", () => {
    expect(Object.keys(REQUIRES_APPROVAL).sort()).toEqual([...REQUEST_KINDS].sort());
  });

  it("画面の依頼入力から出せる種類に、退所は含まれない（退所は、名前の入力で確認する別の入口）", () => {
    expect((ENTRY_KINDS as readonly string[]).includes("discharge")).toBe(false);
  });
});

describe("過去日を受け付けない種類", () => {
  it("食事の変更・欠食・再開は拒否し、入所・退所・アレルギーは拒否しない", () => {
    for (const k of ["diet_change", "temporary_change", "cancellation", "resume"] as const) {
      expect(rejectsPastTarget(k)).toBe(true);
    }
    for (const k of ["admission", "discharge", "allergy_change"] as const) {
      expect(rejectsPastTarget(k)).toBe(false);
    }
  });

  it("対象日は、退所・再開は終了の日、ほかは開始の日", () => {
    expect(requestTargetDate("diet_change", "2026-12-10", null)).toBe("2026-12-10");
    expect(requestTargetDate("cancellation", "2026-12-10", "2026-12-12")).toBe("2026-12-10");
    expect(requestTargetDate("resume", null, "2026-12-12")).toBe("2026-12-12");
    expect(requestTargetDate("discharge", null, "2026-12-12")).toBe("2026-12-12");
  });
});
