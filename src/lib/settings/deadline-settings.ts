import { DEFAULT_DEADLINE_SETTINGS, type DeadlineSettings } from "@/lib/dates/deadline";

// 締切の設定の範囲。DB の check（deadline_rules_*_check）と同じ
export const DEADLINE_DAYS_MIN = 0;
export const DEADLINE_DAYS_MAX = 14;
export const DEADLINE_HOUR_MIN = 0;
export const DEADLINE_HOUR_MAX = 23;

export type DeadlineSettingsParse =
  | {
      ok: true;
      // DB の関数 update_deadline_rules の引数の名前で返す（そのまま rpc に渡せる）
      value: { p_days_first: number; p_days_second: number; p_hour: number };
    }
  | { ok: false; error: string };

function parseInt0(raw: FormDataEntryValue | null): number {
  return typeof raw === "string" && /^\d{1,3}$/.test(raw.trim()) ? Number(raw.trim()) : NaN;
}

/**
 * 締切の設定（1 段目の日数・2 段目の日数・時刻）の入力を検証する。
 *   ・日数は 0〜14 の整数（0 は当日）、時刻は 0〜23 の「時」だけ（分は扱わない）
 *   ・2 段目の日数は、1 段目の日数より小さい
 * DB の check（deadline_rules）と、段の順序の検査も、同じ規則で拒否する。
 */
export function parseDeadlineSettingsForm(fd: FormData): DeadlineSettingsParse {
  const first = parseInt0(fd.get("deadline_days_first"));
  const second = parseInt0(fd.get("deadline_days_second"));
  const hour = parseInt0(fd.get("deadline_hour"));

  const inRange = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

  if (!inRange(first, DEADLINE_DAYS_MIN, DEADLINE_DAYS_MAX)) {
    return {
      ok: false,
      error: `1 段目の日数は、${DEADLINE_DAYS_MIN}〜${DEADLINE_DAYS_MAX} の整数で入力してください。`,
    };
  }
  if (!inRange(second, DEADLINE_DAYS_MIN, DEADLINE_DAYS_MAX)) {
    return {
      ok: false,
      error: `2 段目の日数は、${DEADLINE_DAYS_MIN}〜${DEADLINE_DAYS_MAX} の整数で入力してください。`,
    };
  }
  if (second >= first) {
    return { ok: false, error: "2 段目の日数は、1 段目の日数より小さくしてください。" };
  }
  if (!inRange(hour, DEADLINE_HOUR_MIN, DEADLINE_HOUR_MAX)) {
    return {
      ok: false,
      error: `締切の時刻は、${DEADLINE_HOUR_MIN}〜${DEADLINE_HOUR_MAX} 時の整数で入力してください。`,
    };
  }

  return { ok: true, value: { p_days_first: first, p_days_second: second, p_hour: hour } };
}

/**
 * DB の行（deadline_rules。段ごとに 1 行）から、判定に使う形へ。
 * 段の行がなければ、その段は既定値。DB の private.deadline_status も、同じ扱い。
 */
export function toDeadlineSettings(rows: { stage: number; days_before: number; hour: number }[]): DeadlineSettings {
  const first = rows.find((r) => r.stage === 1);
  const second = rows.find((r) => r.stage === 2);
  return {
    daysFirst: first?.days_before ?? DEFAULT_DEADLINE_SETTINGS.daysFirst,
    hourFirst: first?.hour ?? DEFAULT_DEADLINE_SETTINGS.hourFirst,
    daysSecond: second?.days_before ?? DEFAULT_DEADLINE_SETTINGS.daysSecond,
    hourSecond: second?.hour ?? DEFAULT_DEADLINE_SETTINGS.hourSecond,
  };
}
