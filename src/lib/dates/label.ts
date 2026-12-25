const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

/** 「2026年12月2日（水）」。date は YYYY-MM-DD（JST の日付） */
export function dateLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${y}年${m}月${d}日（${weekday}）`;
}
