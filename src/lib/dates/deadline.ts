import { jstMidnight, toJstDateString } from "./jst";

/**
 * 変更依頼の締切の判定。日数と時刻は、施設ごとの設定（deadline_rules。段ごとに 1 行）。
 *  - 1 段目: 対象日の daysFirst 日前の hourFirst 時（JST）を過ぎている → past_first（受け付けられない可能性がある）
 *  - 2 段目: 対象日の daysSecond 日前の hourSecond 時（JST）を過ぎている → past_second（受け付けられない可能性が高い）
 * 警告のみで、依頼自体は送れる。受付の可否は、厨房が判断する。
 * 同じ規則が、DB の private.deadline_status にもある（依頼を作るときに、deadline_status を記録する）。
 */
export type DeadlineStatus = "normal" | "past_first" | "past_second";

export interface DeadlineSettings {
  /** 1 段目: 対象日の何日前か */
  daysFirst: number;
  /** 2 段目: 対象日の何日前か（1 段目より小さい） */
  daysSecond: number;
  /** 1 段目の締切の時刻（JST の「時」、0〜23） */
  hourFirst: number;
  /** 2 段目の締切の時刻（JST の「時」、0〜23）。画面からは、1 段目と同じ時刻で保存する */
  hourSecond: number;
}

/** これまでの固定値（DB の列の既定値と同じ） */
export const DEFAULT_DEADLINE_SETTINGS: DeadlineSettings = { daysFirst: 5, daysSecond: 2, hourFirst: 15, hourSecond: 15 };

export interface DeadlineResult {
  status: DeadlineStatus;
  /** 1 段目の締切（JST） */
  cutoffFirst: Date;
  /** 2 段目の締切（JST） */
  cutoffSecond: Date;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function cutoff(targetMidnight: Date, daysBefore: number, hour: number): Date {
  return new Date(targetMidnight.getTime() - daysBefore * DAY_MS + hour * HOUR_MS);
}

/**
 * @param targetDate 変更の対象日（YYYY-MM-DD）
 * @param at         判定する時刻（依頼を作る時、または依頼が作られた日時）
 * @param settings   その施設の締切の設定
 */
export function checkRequestDeadline(
  targetDate: string,
  at: Date = new Date(),
  settings: DeadlineSettings = DEFAULT_DEADLINE_SETTINGS,
): DeadlineResult {
  const midnight = jstMidnight(targetDate);
  const cutoffFirst = cutoff(midnight, settings.daysFirst, settings.hourFirst);
  const cutoffSecond = cutoff(midnight, settings.daysSecond, settings.hourSecond);

  let status: DeadlineStatus = "normal";
  // ちょうど締切の時刻までは、まだ間に合う（「過ぎている」のは、それより後）
  if (at.getTime() > cutoffSecond.getTime()) status = "past_second";
  else if (at.getTime() > cutoffFirst.getTime()) status = "past_first";

  return { status, cutoffFirst, cutoffSecond };
}

/**
 * 対象日が、今日（JST）より前か。前なら、依頼は受け付けない（当日は、警告つきで受け付ける）。
 * DB の private.insert_request にも、同じ規則がある。
 */
export function isPastTargetDate(targetDate: string, at: Date = new Date()): boolean {
  jstMidnight(targetDate); // 不正な日付は RangeError
  return targetDate < toJstDateString(at);
}

/** 対象日が過去日のときに、画面に出す文言 */
export const PAST_TARGET_MESSAGE = "対象の日が過去の日付です。今日以降の日付を指定してください。";

/** 「N 日前」。0 日は「当日」 */
export function daysBeforeLabel(days: number): string {
  return days === 0 ? "当日" : `${days}日前`;
}

/** 入力中に出す、締切の警告の文言 */
export function deadlineMessage(status: Exclude<DeadlineStatus, "normal">, settings: DeadlineSettings): string {
  return status === "past_first"
    ? `変更可能な${daysBeforeLabel(settings.daysFirst)}を過ぎています。変更を受け付けられない可能性があります。`
    : `${daysBeforeLabel(settings.daysSecond)}を過ぎています。変更を受け付けられない可能性が高いです。`;
}
