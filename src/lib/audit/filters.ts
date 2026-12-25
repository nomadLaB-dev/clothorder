import { addDays, jstMidnight, parseDateOr } from "@/lib/dates/jst";
import { isAuditCategory, type AuditCategory } from "./categories";

/**
 * 操作ログ画面（/audit-logs）と、CSV（/audit-logs/csv）の、絞り込み。
 * URL のクエリを、決まった値だけに直す（不正な値・知らない値は、既定に戻す）。画面と CSV が、同じ関数を使う。
 *
 *   ?tab=logs|meals        操作ログ／食事の提供記録（既定: logs）
 *   ?scope=recent|archive  直近 3 か月／アーカイブ（既定: recent）
 *   ?from=YYYY-MM-DD&to=…  期間（日本時間の日付。両端を含む）
 *   ?category=…            操作ログの区分（操作ログだけ）
 *   ?resident=<uuid>       利用者
 *   ?page=N                画面のページ（CSV では、使わない）
 */

export const AUDIT_PAGE_SIZE = 50;

export const AUDIT_TABS = ["logs", "meals"] as const;
export type AuditTab = (typeof AUDIT_TABS)[number];

export const AUDIT_SCOPES = ["recent", "archive"] as const;
export type AuditScope = (typeof AUDIT_SCOPES)[number];

export interface AuditFilters {
  tab: AuditTab;
  scope: AuditScope;
  from: string | null;
  to: string | null;
  category: AuditCategory | null;
  resident: string | null;
  page: number;
}

type ParamSource = URLSearchParams | Record<string, string | string[] | undefined>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PAGE = 100_000;

function pick(source: ParamSource, key: string): string | undefined {
  if (source instanceof URLSearchParams) return source.get(key) ?? undefined;
  const v = source[key];
  return Array.isArray(v) ? v[0] : v;
}

function parseDate(value: string | undefined): string | null {
  if (!value) return null;
  const parsed = parseDateOr(value, "");
  return parsed === "" ? null : parsed;
}

export function parseAuditFilters(source: ParamSource): AuditFilters {
  const tabValue = pick(source, "tab");
  const scopeValue = pick(source, "scope");
  const categoryValue = pick(source, "category");
  const residentValue = pick(source, "resident");
  const pageValue = pick(source, "page");

  let from = parseDate(pick(source, "from"));
  let to = parseDate(pick(source, "to"));
  if (from && to && from > to) [from, to] = [to, from];

  const tab: AuditTab = tabValue === "meals" ? "meals" : "logs";
  const page = pageValue && /^\d{1,6}$/.test(pageValue) ? Math.min(Math.max(Number(pageValue), 1), MAX_PAGE) : 1;

  return {
    tab,
    scope: scopeValue === "archive" ? "archive" : "recent",
    from,
    to,
    // 区分は、操作ログだけの絞り込み
    category: tab === "logs" && isAuditCategory(categoryValue) ? categoryValue : null,
    resident: residentValue && UUID_RE.test(residentValue) ? residentValue : null,
    page,
  };
}

function toQuery(filters: AuditFilters, withPage: boolean): string {
  const q = new URLSearchParams();
  if (filters.tab !== "logs") q.set("tab", filters.tab);
  if (filters.scope !== "recent") q.set("scope", filters.scope);
  if (filters.from) q.set("from", filters.from);
  if (filters.to) q.set("to", filters.to);
  if (filters.tab === "logs" && filters.category) q.set("category", filters.category);
  if (filters.resident) q.set("resident", filters.resident);
  if (withPage && filters.page > 1) q.set("page", String(filters.page));
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** 画面へのリンク。overrides で、一部だけ変える（ページ以外を変えたら、1 ページ目に戻す） */
export function auditHref(filters: AuditFilters, overrides: Partial<AuditFilters> = {}): string {
  const next = { ...filters, ...overrides };
  if (!("page" in overrides)) next.page = 1;
  return `/audit-logs${toQuery(next, true)}`;
}

/** CSV へのリンク（絞り込みに合う、全件。ページは、使わない） */
export function auditCsvHref(filters: AuditFilters): string {
  return `/audit-logs/csv${toQuery(filters, false)}`;
}

/**
 * 操作ログの期間を、created_at の範囲にする（日本時間の日付 → 時刻。to は、その日の終わりまで）。
 * gte は「以上」、lt は「未満」。
 */
export function logTimeRange(filters: Pick<AuditFilters, "from" | "to">): { gte: string | null; lt: string | null } {
  return {
    gte: filters.from ? jstMidnight(filters.from).toISOString() : null,
    lt: filters.to ? jstMidnight(addDays(filters.to, 1)).toISOString() : null,
  };
}

/** CSV のファイル名（日本語。ダウンロードで使う） */
export function auditCsvFileName(filters: AuditFilters, today: string): string {
  const base = `${filters.tab === "logs" ? "操作ログ" : "提供記録"}_${filters.scope === "archive" ? "アーカイブ" : "直近"}`;
  const compact = (d: string | null) => (d ? d.replaceAll("-", "") : "");
  const range = filters.from || filters.to ? `${compact(filters.from)}-${compact(filters.to)}` : compact(today);
  return `${base}_${range}.csv`;
}
