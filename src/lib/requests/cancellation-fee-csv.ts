import { CSV_BOM, csvRow } from "@/lib/csv/format";
import { formatJstTimestamp } from "@/lib/dates/jst";

export const CANCELLATION_FEE_CSV_HEADER = [
  "対象月",
  "対象日",
  "期間",
  "利用者名",
  "依頼種別",
  "締切区分",
  "キャンセル料状態",
  "対象食数",
  "金額（円）",
  "メモ",
  "依頼日時",
  "更新日時",
  "更新者",
] as const;

export interface CancellationFeeCsvRow {
  billingDate: string;
  periodLabel: string;
  residentName: string;
  kindLabel: string;
  deadlineLabel: string;
  feeStatusLabel: string;
  meals: number | null;
  yen: number | null;
  note: string | null;
  /** 依頼日時（ISO 8601 文字列） */
  createdAt: string;
  /** キャンセル料の更新日時（ISO 8601 文字列） */
  updatedAt: string | null;
  updatedByName: string | null;
}

/** 締切区分（DB の deadline_status）を CSV 用の日本語ラベルにする */
export function formatDeadlineStatusCsvLabel(status: string): string {
  switch (status) {
    case "normal":
      return "締切内";
    case "past_first":
      return "締切超過（1段目）";
    case "past_second":
      return "締切超過（2段目）";
    default:
      return status;
  }
}

/** キャンセル料一覧 CSV のファイル名 */
export function cancellationFeeCsvFilename(month: string): string {
  return `clothorder-cancellation-fees-${month}.csv`;
}

/**
 * 月次キャンセル料一覧の CSV 文字列（UTF-8 BOM + CRLF + 数式インジェクション対策）を作る。
 */
export function buildCancellationFeeCsv(month: string, rows: readonly CancellationFeeCsvRow[]): string {
  let out = CSV_BOM + csvRow(CANCELLATION_FEE_CSV_HEADER);
  for (const row of rows) {
    out += csvRow([
      month,
      row.billingDate,
      row.periodLabel,
      row.residentName,
      row.kindLabel,
      row.deadlineLabel,
      row.feeStatusLabel,
      row.meals,
      row.yen,
      row.note,
      formatJstTimestamp(row.createdAt),
      formatJstTimestamp(row.updatedAt),
      row.updatedByName,
    ]);
  }
  return out;
}
