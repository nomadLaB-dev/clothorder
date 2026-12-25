import { describe, expect, it } from "vitest";
import {
  ENTRY_CATEGORIES,
  ENTRY_CATEGORY_LABELS,
  entryKind,
  type CancellationAction,
  type EntryPeriod,
} from "./entry-choice";
import { ENTRY_KINDS, requiresApproval } from "./kinds";

const PERIODS: EntryPeriod[] = ["permanent", "limited"];
const ACTIONS: CancellationAction[] = ["start", "end"];

describe("entryKind", () => {
  it("食箋の変更は、ずっと／期間限定で、送る種類が変わる", () => {
    expect(entryKind("diet", "permanent", "start")).toBe("diet_change");
    expect(entryKind("diet", "limited", "start")).toBe("temporary_change");
  });

  it("おやつの変更は、期間・欠食の操作に関わらず snack_change", () => {
    for (const p of PERIODS) for (const a of ACTIONS) expect(entryKind("snack", p, a)).toBe("snack_change");
  });

  it("欠食は、始める／終わらせる で、cancellation／resume", () => {
    expect(entryKind("cancellation", "permanent", "start")).toBe("cancellation");
    expect(entryKind("cancellation", "permanent", "end")).toBe("resume");
  });

  it("食箋の期間は、欠食の種類に影響しない（逆も同じ）", () => {
    for (const p of PERIODS) expect(entryKind("cancellation", p, "start")).toBe("cancellation");
    for (const a of ACTIONS) expect(entryKind("diet", "limited", a)).toBe("temporary_change");
  });

  it("どの組み合わせでも、依頼入力の種類（ENTRY_KINDS）で、承認が要る種類になる", () => {
    for (const c of ENTRY_CATEGORIES) {
      for (const p of PERIODS) {
        for (const a of ACTIONS) {
          const k = entryKind(c, p, a);
          expect(ENTRY_KINDS).toContain(k);
          expect(requiresApproval(k)).toBe(true);
        }
      }
    }
  });

  it("5 つの種類すべてに、画面から行ける", () => {
    const reachable = new Set<string>();
    for (const c of ENTRY_CATEGORIES) for (const p of PERIODS) for (const a of ACTIONS) reachable.add(entryKind(c, p, a));
    expect([...reachable].sort()).toEqual([...ENTRY_KINDS].sort());
  });

  it("全ての区分に、表示名がある", () => {
    for (const c of ENTRY_CATEGORIES) expect(ENTRY_CATEGORY_LABELS[c]).toBeTruthy();
  });
});
