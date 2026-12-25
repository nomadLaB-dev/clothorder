import { jstMidnight } from "@/lib/dates/jst";

/** 賞味期限の状態: 期限切れ（赤）／ 間近（7 日以内、黄）／ 正常（緑） */
export type ExpiryStatus = "expired" | "soon" | "ok";

/** 「間近」とみなす日数（今日を含む。賞味期限まで 7 日以内） */
export const SOON_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** 賞味期限までの日数（今日が期限なら 0、昨日が期限なら -1） */
export function daysUntil(expiresOn: string, today: string): number {
  return Math.round((jstMidnight(expiresOn).getTime() - jstMidnight(today).getTime()) / DAY_MS);
}

export function expiryStatus(expiresOn: string, today: string): { status: ExpiryStatus; days: number } {
  const days = daysUntil(expiresOn, today);
  if (days < 0) return { status: "expired", days };
  if (days <= SOON_DAYS) return { status: "soon", days };
  return { status: "ok", days };
}

export function expiryLabel(expiresOn: string, today: string): string {
  const { status, days } = expiryStatus(expiresOn, today);
  if (status === "expired") return `期限切れ（${Math.abs(days)} 日前）`;
  if (days === 0) return "今日まで";
  if (days === 1) return "明日まで";
  return `あと ${days} 日`;
}

/** 賞味期限が近い順（同じ日は、商品名の順）。期限切れが、先頭に来る。 */
export function compareByExpiry(
  a: { expires_on: string; name: string },
  b: { expires_on: string; name: string },
): number {
  if (a.expires_on !== b.expires_on) return a.expires_on < b.expires_on ? -1 : 1;
  return a.name.localeCompare(b.name, "ja");
}
