import { ALL_WEEKDAYS, describeWeekdays, maskToWeekdays } from "@/lib/diet/skips";

/**
 * おやつ（基本食箋とは別の、専用のデータ）。DB の snack_plan と同じ規則で、ある日のあり/なしを決める。
 *   期間限定（snack_exceptions）の最新に作ったもの → 基本のおやつ（snack_settings）のその日に有効な最新の版 → なし
 * あり/なしは、曜日ごと（weekday_mask のビット。月 = 1 … 日 = 64。127 = 毎日あり、0 = なし）。
 * 食数の計算には使わない（食数は、DB の meal_counts / snack_plan が、唯一の計算元）。画面の「いまの設定」の表示用。
 */
export interface SnackSettingLike {
  id: string;
  valid_from: string;
  weekday_mask: number;
  created_at: string;
}

export interface SnackExceptionLike {
  id: string;
  start_date: string;
  end_date: string;
  weekday_mask: number;
  created_at: string;
}

/** 新しい版が先頭（有効になる日の降順） */
export function sortSettingsNewestFirst<T extends SnackSettingLike>(settings: readonly T[]): T[] {
  return [...settings].sort((a, b) => (a.valid_from < b.valid_from ? 1 : a.valid_from > b.valid_from ? -1 : 0));
}

/** 期間限定は、開始日の新しい順 */
export function sortExceptionsNewestFirst<T extends SnackExceptionLike>(exceptions: readonly T[]): T[] {
  return [...exceptions].sort((a, b) => (a.start_date < b.start_date ? 1 : a.start_date > b.start_date ? -1 : 0));
}

/** その日に有効な、基本のおやつの版（なければ null） */
export function pickSettingForDate<T extends SnackSettingLike>(settings: readonly T[], date: string): T | null {
  return sortSettingsNewestFirst(settings).find((s) => s.valid_from <= date) ?? null;
}

/** その日にかかる、期間限定のうち、最新に作ったもの（なければ null） */
export function pickExceptionForDate<T extends SnackExceptionLike>(exceptions: readonly T[], date: string): T | null {
  const hits = exceptions.filter((e) => e.start_date <= date && date <= e.end_date);
  if (hits.length === 0) return null;
  return hits.reduce((a, b) => (b.created_at > a.created_at || (b.created_at === a.created_at && b.id > a.id) ? b : a));
}

export const ALL_DAYS_MASK = 127;

/** 日付（YYYY-MM-DD）の曜日。1（月）〜 7（日）。カレンダー上の日付なので、時差の影響を受けない */
export function isoWeekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

/** ビットの中で、その曜日（1〜7）が「あり」か */
export function maskHasWeekday(mask: number, weekday: number): boolean {
  return ((mask >> (weekday - 1)) & 1) === 1;
}

/** その日のおやつの、あり/なし（DB の snack_plan と同じ規則） */
export function snackOn(
  settings: readonly SnackSettingLike[],
  exceptions: readonly SnackExceptionLike[],
  date: string,
): boolean {
  const ex = pickExceptionForDate(exceptions, date);
  const mask = ex ? ex.weekday_mask : (pickSettingForDate(settings, date)?.weekday_mask ?? 0);
  return maskHasWeekday(mask, isoWeekday(date));
}

const monthDay = (date: string) => {
  const [, m, d] = date.split("-").map(Number);
  return `${m}月${d}日`;
};

export const snackLabel = (enabled: boolean) => (enabled ? "あり" : "なし");

/** 曜日のビットを、人が読める文にする（「毎日あり」「火・木曜だけ あり」「なし」） */
export function describeSnackMask(mask: number): string {
  const days = maskToWeekdays(mask);
  if (days.length === 0) return "なし";
  if (days.length === ALL_WEEKDAYS.length) return "毎日あり";
  return `${describeWeekdays(days)}だけ あり`;
}

/** 基本のおやつの版を、人が読める文にする（例: 「12月10日から 毎日あり」） */
export function describeSnackSetting(s: Pick<SnackSettingLike, "valid_from" | "weekday_mask">): string {
  return `${monthDay(s.valid_from)}から ${describeSnackMask(s.weekday_mask)}`;
}

/** 期間限定を、人が読める文にする（例: 「12月3日〜12月5日 なし」） */
export function describeSnackException(e: Pick<SnackExceptionLike, "start_date" | "end_date" | "weekday_mask">): string {
  const range = e.start_date === e.end_date ? monthDay(e.start_date) : `${monthDay(e.start_date)}〜${monthDay(e.end_date)}`;
  return `${range} ${describeSnackMask(e.weekday_mask)}`;
}
