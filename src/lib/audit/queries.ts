import "server-only";
import type { Row } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/server";
import { categoryOrExpression } from "./categories";
import { AUDIT_PAGE_SIZE, logTimeRange, type AuditFilters } from "./filters";

/**
 * 操作ログ・提供記録の読み込み（システム管理者だけ。DB の RLS が、それ以外には 0 行にする）。
 * 画面（1 ページぶん）と、CSV（絞り込みに合う全件）が、同じ絞り込みの組み立てを使う。
 */

export type AuditLogRow = Row<"audit_logs"> & { archived_at?: string };
export type MealRecordRow = Row<"meal_records"> & { archived_at?: string };

const LOG_COLUMNS =
  "id, created_at, table_name, record_id, action, actor_id, actor_name, actor_role, staff_id, staff_name, resident_id, old_data, new_data";
const MEAL_COLUMNS =
  "id, created_at, meal_date, meal, resident_id, resident_name, floor, room, status, staple_cooking, staple_portion, staple_grams, side_form, soup_form, utensils, restrictions, allergy_status, allergens, allergy_note, card_note, issue";

/**
 * 取得の範囲が、総件数より後ろ（PostgREST の 416。「範囲を満たせない」）のときの、エラーコード。
 * 画面では「そのページには、記録がない」、CSV では「最後まで読んだ」として扱う（エラーにしない）。
 */
const RANGE_NOT_SATISFIABLE = "PGRST103";

/** CSV の 1 回の取得の件数。Supabase の API の上限（config.toml の api.max_rows = 1000）に合わせる */
export const EXPORT_BATCH_SIZE = 1000;
/** CSV に出せる行数の上限（これを超えるときは、期間を絞ってもらう） */
export const EXPORT_MAX_ROWS = 200_000;

// テーブル名を、文字列（直近／アーカイブ）から選ぶため、必要な操作だけの型にする（masters/actions.ts と同じ流儀）
interface FilterQuery
  extends PromiseLike<{ data: unknown[] | null; error: { message: string; code?: string } | null; count: number | null }> {
  gte(column: string, value: string): FilterQuery;
  lt(column: string, value: string): FilterQuery;
  lte(column: string, value: string): FilterQuery;
  eq(column: string, value: string): FilterQuery;
  or(filters: string): FilterQuery;
  order(column: string, options?: { ascending?: boolean }): FilterQuery;
  range(from: number, to: number): FilterQuery;
}
interface SelectableTable {
  select(columns: string, options?: { count?: "exact"; head?: boolean }): FilterQuery;
}

async function tableFor(filters: AuditFilters): Promise<SelectableTable> {
  const supabase = await createClient();
  const archive = filters.scope === "archive";
  const name = filters.tab === "logs" ? (archive ? "audit_logs_archive" : "audit_logs") : archive ? "meal_records_archive" : "meal_records";
  return supabase.from(name) as unknown as SelectableTable;
}

/**
 * 絞り込みと並び順（どちらも、全体の順序が一意に決まる）。
 * until: この時刻より後に作られた行は、含めない（CSV の取得中に、行が増えても、ページがずれないように）。
 */
function applyFilters(query: FilterQuery, filters: AuditFilters, until?: string): FilterQuery {
  let q = query;
  if (filters.tab === "logs") {
    const { gte, lt } = logTimeRange(filters);
    if (gte) q = q.gte("created_at", gte);
    if (lt) q = q.lt("created_at", lt);
    if (filters.category) q = q.or(categoryOrExpression(filters.category));
  } else {
    if (filters.from) q = q.gte("meal_date", filters.from);
    if (filters.to) q = q.lte("meal_date", filters.to);
  }
  if (filters.resident) q = q.eq("resident_id", filters.resident);
  if (until) q = q.lte("created_at", until);
  return q;
}

function applyOrder(query: FilterQuery, filters: AuditFilters): FilterQuery {
  if (filters.tab === "logs") {
    return query.order("created_at", { ascending: false }).order("id", { ascending: false });
  }
  return query
    .order("meal_date", { ascending: false })
    .order("floor", { ascending: true })
    .order("room", { ascending: true })
    .order("resident_id", { ascending: true })
    .order("meal", { ascending: true });
}

const columnsFor = (filters: AuditFilters) => (filters.tab === "logs" ? LOG_COLUMNS : MEAL_COLUMNS);

export interface AuditPage<T> {
  rows: T[];
  /** 絞り込みに合う、全件の数 */
  total: number;
}

async function loadPage(filters: AuditFilters): Promise<AuditPage<unknown>> {
  const table = await tableFor(filters);
  const from = (filters.page - 1) * AUDIT_PAGE_SIZE;
  const { data, error, count } = await applyOrder(
    applyFilters(table.select(columnsFor(filters), { count: "exact" }), filters),
    filters,
  ).range(from, from + AUDIT_PAGE_SIZE - 1);
  if (error?.code === RANGE_NOT_SATISFIABLE) {
    // ページ番号が、最後のページより先（URL の手入力など）。件数は、別に数える（416 では、件数が返らない）
    const { error: countError, count: total } = await applyFilters(
      table.select("id", { count: "exact", head: true }),
      filters,
    );
    if (countError) throw new Error(`ログの件数を数えられませんでした: ${countError.message}`);
    return { rows: [], total: total ?? 0 };
  }
  if (error) throw new Error(`ログを読み込めませんでした: ${error.message}`);
  return { rows: data ?? [], total: count ?? 0 };
}

export async function loadAuditLogPage(filters: AuditFilters): Promise<AuditPage<AuditLogRow>> {
  return (await loadPage({ ...filters, tab: "logs" })) as AuditPage<AuditLogRow>;
}

export async function loadMealRecordPage(filters: AuditFilters): Promise<AuditPage<MealRecordRow>> {
  return (await loadPage({ ...filters, tab: "meals" })) as AuditPage<MealRecordRow>;
}

/** CSV に出す行数（絞り込みに合う全件） */
export async function countExportRows(filters: AuditFilters, until: string): Promise<number> {
  const table = await tableFor(filters);
  const { error, count } = await applyFilters(table.select("id", { count: "exact", head: true }), filters, until);
  if (error) throw new Error(`ログの件数を数えられませんでした: ${error.message}`);
  return count ?? 0;
}

/**
 * 絞り込みに合う全件を、EXPORT_BATCH_SIZE 件ずつ返す（CSV 用）。
 * 1 回に返る件数が、要求より少なくても（API の上限）、受け取った分だけ進め、空が返るまで続ける。
 *
 * Supabase のクライアント（Cookie を読む）は、ここ（応答を返す前）で作る。
 * 返すジェネレーターは、応答のストリームの途中で動くので、その中で、リクエスト専用の API（cookies()）を呼ばせない。
 */
export async function openExportRows(filters: AuditFilters, until: string): Promise<AsyncGenerator<unknown[]>> {
  const table = await tableFor(filters);
  return (async function* () {
    let offset = 0;
    for (;;) {
      const { data, error } = await applyOrder(
        applyFilters(table.select(columnsFor(filters)), filters, until),
        filters,
      ).range(offset, offset + EXPORT_BATCH_SIZE - 1);
      // 取得の途中で、行が減ったとき（定期処理が、古いログを、アーカイブへ移したなど）は、最後まで読んだとみなす
      if (error?.code === RANGE_NOT_SATISFIABLE) return;
      if (error) throw new Error(`ログを読み込めませんでした: ${error.message}`);
      if (!data || data.length === 0) return;
      yield data;
      offset += data.length;
    }
  })();
}

export interface ResidentOption {
  id: string;
  name: string;
  room: number | null;
}

/** 利用者の絞り込み・名前の表示用（いまの利用者。部屋順） */
export async function loadResidentOptions(): Promise<ResidentOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("residents")
    .select("id, name, room")
    .order("room", { ascending: true, nullsFirst: false })
    .order("name", { ascending: true });
  if (error) throw new Error(`利用者を読み込めませんでした: ${error.message}`);
  return data ?? [];
}

/** アカウントの表示名（パスワードの再発行の対象を示すのに使う） */
export async function loadAccountNames(): Promise<Map<string, string>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("id, display_name");
  if (error) throw new Error(`アカウントを読み込めませんでした: ${error.message}`);
  return new Map((data ?? []).map((p) => [p.id, p.display_name]));
}
