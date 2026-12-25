import type { ENTRY_KINDS } from "./kinds";

/** 依頼入力の画面で選ぶ、大きな区分 */
export const ENTRY_CATEGORIES = ["diet", "snack", "cancellation"] as const;
export type EntryCategory = (typeof ENTRY_CATEGORIES)[number];

export const ENTRY_CATEGORY_LABELS: Record<EntryCategory, string> = {
  diet: "食箋の変更",
  snack: "おやつの変更",
  cancellation: "欠食",
};

/** 食箋の変更の期間: ずっと（永続）／期間限定 */
export type EntryPeriod = "permanent" | "limited";

/** 欠食の操作: 欠食を始める／終了未定の欠食を終わらせる（再開） */
export type CancellationAction = "start" | "end";

/**
 * 画面の選択から、サーバーへ送る依頼の種類（kind）を決める。
 * DB の依頼の種類は、これまでと同じ（画面だけを、まとめている）。
 *   食箋の変更 × ずっと     → diet_change（基本食箋の変更）
 *   食箋の変更 × 期間限定   → temporary_change
 *   おやつの変更            → snack_change
 *   欠食 × 始める           → cancellation
 *   欠食 × 終わらせる       → resume
 */
export function entryKind(
  category: EntryCategory,
  period: EntryPeriod,
  cancellationAction: CancellationAction,
): (typeof ENTRY_KINDS)[number] {
  switch (category) {
    case "diet":
      return period === "permanent" ? "diet_change" : "temporary_change";
    case "snack":
      return "snack_change";
    case "cancellation":
      return cancellationAction === "start" ? "cancellation" : "resume";
  }
}
