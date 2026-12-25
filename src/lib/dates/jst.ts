/**
 * 日本時間（JST、Asia/Tokyo）の日付処理。
 * 食箋の「日」は、すべて日本時間で数える。
 */

const JST_OFFSET = "+09:00";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 日本時間の日付（YYYY-MM-DD）にする。 */
export function toJstDateString(date: Date = new Date()): string {
  // sv-SE ロケールは YYYY-MM-DD 形式で出力される
  return date.toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
}

/** YYYY-MM-DD を、日本時間のその日の 0:00 の Date にする。不正な日付は例外。 */
export function jstMidnight(dateString: string): Date {
  if (!DATE_RE.test(dateString)) {
    throw new RangeError(`日付は YYYY-MM-DD 形式で指定してください: ${dateString}`);
  }
  const date = new Date(`${dateString}T00:00:00${JST_OFFSET}`);
  if (Number.isNaN(date.getTime()) || toJstDateString(date) !== dateString) {
    throw new RangeError(`存在しない日付です: ${dateString}`);
  }
  return date;
}

/** YYYY-MM-DD に、日数を足す（負の数も可）。日本時間の暦で数える。 */
export function addDays(dateString: string, days: number): string {
  const base = jstMidnight(dateString);
  return toJstDateString(new Date(base.getTime() + days * 24 * 60 * 60 * 1000));
}

/** 画面の URL などで受け取った日付を検証する。正しくなければ、fallback を返す。 */
export function parseDateOr(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  try {
    jstMidnight(value);
    return value;
  } catch {
    return fallback;
  }
}

/** 日時を、日本時間の「M/D HH:mm」にする（画面の表示用） */
export function formatJstDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** 日時を、日本時間の「YYYY-MM-DD HH:mm:ss」にする（CSV 用。年・秒まで出す）。不正な値は空文字 */
export function formatJstTimestamp(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  // sv-SE ロケールは「YYYY-MM-DD HH:mm:ss」の形で出力される
  return d.toLocaleString("sv-SE", { timeZone: "Asia/Tokyo" });
}
