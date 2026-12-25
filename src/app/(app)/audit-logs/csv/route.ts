import type { NextRequest } from "next/server";
import { hasPermission } from "@/lib/auth/permissions";
import { requireAuth } from "@/lib/auth/profile";
import { LOG_CSV_HEADER, MEAL_CSV_HEADER, logCsvRow, mealCsvRow } from "@/lib/audit/csv";
import { auditCsvFileName, parseAuditFilters } from "@/lib/audit/filters";
import { sortMealsWithinResident } from "@/lib/audit/meal-order";
import {
  EXPORT_MAX_ROWS,
  countExportRows,
  loadAccountNames,
  loadResidentOptions,
  openExportRows,
  type MealRecordRow,
} from "@/lib/audit/queries";
import { CSV_BOM, csvRow, type CsvCell } from "@/lib/csv/format";
import { csvErrorResponse, csvResponse } from "@/lib/csv/response";
import { toJstDateString } from "@/lib/dates/jst";

export const dynamic = "force-dynamic";

/**
 * 操作ログ・食事の提供記録の CSV（絞り込みに合う、全件）。システム管理者だけ。
 *
 *   ?tab=logs|meals ?scope=recent|archive ?from=YYYY-MM-DD ?to=YYYY-MM-DD ?category=… ?resident=<uuid>
 *   （画面（/audit-logs）と同じ絞り込み。page は、使わない）
 *
 * 権限は、画面と同じ（DB の RLS も、システム管理者以外には、0 行にする）。
 * Supabase の API は 1 回 1,000 行までなので、1,000 行ずつ取り、流しながら返す（全件を、メモリに載せない）。
 */
export async function GET(request: NextRequest) {
  // 未ログインは /login、無効なアカウントは /no-access へ（redirect は、例外で飛ぶので、try の外）
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "viewAuditLogs")) {
    return csvErrorResponse(403, "操作ログを見る権限がありません。");
  }

  const filters = parseAuditFilters(request.nextUrl.searchParams);
  const archive = filters.scope === "archive";
  // この時刻より後の行は、含めない（取得の途中で行が増えても、ページがずれて、重複・欠けが出ないように）
  const until = new Date().toISOString();

  try {
    const total = await countExportRows(filters, until);
    if (total > EXPORT_MAX_ROWS) {
      return csvErrorResponse(
        413,
        `件数が多すぎて出力できません（${total.toLocaleString("ja-JP")} 件。上限は ${EXPORT_MAX_ROWS.toLocaleString("ja-JP")} 件）。期間を絞って、もう一度お試しください。`,
      );
    }

    const [residents, accountNames] = await Promise.all([loadResidentOptions(), loadAccountNames()]);
    const logCtx = {
      residentNames: new Map(residents.map((r) => [r.id, r.name])),
      accountNames,
      archive,
    };
    const header = filters.tab === "logs" ? LOG_CSV_HEADER : MEAL_CSV_HEADER;
    const toCells = (row: unknown): CsvCell[] =>
      filters.tab === "logs" ? logCsvRow(row, logCtx) : mealCsvRow(row, { archive });

    const rows = await openExportRows(filters, until);
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(CSV_BOM + csvRow(header)));
      },
      async pull(controller) {
        try {
          const next = await rows.next();
          if (next.done) {
            controller.close();
            return;
          }
          const batch = filters.tab === "meals" ? sortMealsWithinResident(next.value as MealRecordRow[]) : next.value;
          controller.enqueue(encoder.encode(batch.map((row) => csvRow(toCells(row))).join("")));
        } catch (error) {
          // 途中で止めて、ダウンロードを失敗させる（欠けた CSV を、完全なものとして、渡さない）
          console.error("操作ログの CSV を作れませんでした", error);
          controller.error(error);
        }
      },
      async cancel() {
        await rows.return(undefined);
      },
    });

    return csvResponse(stream, auditCsvFileName(filters, toJstDateString()));
  } catch (error) {
    console.error("操作ログの CSV を作れませんでした", error);
    return csvErrorResponse(500, "CSV を作れませんでした。しばらくしてから、もう一度お試しください。");
  }
}
