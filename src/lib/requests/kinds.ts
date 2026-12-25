import type { DeadlineSettings } from "@/lib/dates/deadline";
import { MEAL_LABELS, type MealSlot } from "@/lib/diet/labels";

export const REQUEST_KINDS = [
  "admission",
  "discharge",
  "diet_change",
  "allergy_change",
  "temporary_change",
  "cancellation",
  "resume",
  "snack_change",
] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

export const REQUEST_KIND_LABELS: Record<RequestKind, string> = {
  admission: "入所",
  discharge: "退所",
  diet_change: "基本食箋の変更",
  allergy_change: "アレルギーの変更",
  temporary_change: "食箋の変更（期間限定）",
  cancellation: "欠食",
  resume: "欠食の終了（再開）",
  snack_change: "おやつの変更",
};

export type RequestStatus = "pending" | "approved" | "rejected" | "withdrawn";

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  pending: "承認待ち",
  approved: "承認済み",
  rejected: "否認",
  withdrawn: "取り下げ",
};

/**
 * 厨房の承認が要る種類【確定】。DB の private.requires_approval と同じ（テストで確認している）。
 *   承認が要る: 食事の形態の変更（基本食箋・期間限定）、食事停止（欠食・欠食の終了）、おやつの変更
 *   承認なし（すぐ反映して、厨房に通知する）: 入所（新規・再入所）、退所、アレルギーの変更
 */
export const REQUIRES_APPROVAL: Record<RequestKind, boolean> = {
  admission: false,
  discharge: false,
  diet_change: true,
  allergy_change: false,
  temporary_change: true,
  cancellation: true,
  resume: true,
  snack_change: true,
};

export function requiresApproval(kind: RequestKind): boolean {
  return REQUIRES_APPROVAL[kind];
}

/**
 * 対象日が今日より前だと、受け付けない種類。DB の private.insert_request と同じ。
 * 入所・退所は、すでに起きたことを後から登録する運用があるので、対象にしない（警告のみ）。
 */
const REJECTS_PAST_TARGET: Record<RequestKind, boolean> = {
  admission: false,
  discharge: false,
  diet_change: true,
  allergy_change: false,
  temporary_change: true,
  cancellation: true,
  resume: true,
  snack_change: true,
};

export function rejectsPastTarget(kind: RequestKind): boolean {
  return REJECTS_PAST_TARGET[kind];
}

/** 締切の判定の基準になる日（変更が効き始める日。退所・再開は、終了の日） */
export function requestTargetDate(kind: RequestKind, startDate: string | null, endDate: string | null): string | null {
  return kind === "discharge" || kind === "resume" ? endDate : startDate;
}

export function isRequestKind(value: unknown): value is RequestKind {
  return typeof value === "string" && (REQUEST_KINDS as readonly string[]).includes(value);
}

/**
 * 画面の「依頼入力」（/requests/new）から出す種類（厨房の承認が必要な 5 種類）。
 * 新規入所・再入所・退所・アレルギーの変更（即時反映）は、利用者の画面から行う。
 */
export const ENTRY_KINDS = ["diet_change", "temporary_change", "snack_change", "cancellation", "resume"] as const;

interface PeriodLike {
  kind: RequestKind;
  start_date: string | null;
  start_meal: MealSlot | null;
  end_date: string | null;
  end_meal: MealSlot | null;
}

const at = (date: string | null, meal: MealSlot | null, suffix: string) =>
  date && meal ? `${date}（${MEAL_LABELS[meal]}${suffix}）` : "—";

/** 依頼の期間を、人が読める文字にする */
export function describeRequestPeriod(r: PeriodLike): string {
  switch (r.kind) {
    case "admission":
    case "diet_change":
      return `${at(r.start_date, r.start_meal, "から")}`;
    case "discharge":
      return `${at(r.end_date, r.end_meal, "まで")}`;
    case "allergy_change":
      return "承認されたときから";
    case "snack_change":
      // おやつは日単位（食事は、持たない）。終了日なしは、開始日から、ずっと
      return r.start_date
        ? r.end_date
          ? `${r.start_date} 〜 ${r.end_date}（期間限定）`
          : `${r.start_date} から`
        : "—";
    case "resume":
      return `${at(r.end_date, r.end_meal, "まで")}欠食 → その次の食事から再開`;
    case "temporary_change":
    case "cancellation":
      return `${at(r.start_date, r.start_meal, "から")} 〜 ${r.end_date ? at(r.end_date, r.end_meal, "まで") : "未定（このまま続く）"}`;
  }
}

/**
 * 締切の警告（対象日の N 日前・M 日前の締切）の表示。警告のみで、依頼は送れる。
 * 日数は、いまの設定の値。依頼に記録されているのは、作成した時点の「段」（past_first / past_second）だけ。
 */
export function deadlineStatusLabel(status: "past_first" | "past_second", settings: DeadlineSettings): string {
  const days = status === "past_first" ? settings.daysFirst : settings.daysSecond;
  return `${days === 0 ? "当日" : `${days} 日前`}の締切を過ぎています`;
}
