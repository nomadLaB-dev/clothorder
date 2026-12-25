import { isRole, ROLE_LABELS } from "@/lib/auth/roles";
import { formatJstTimestamp } from "@/lib/dates/jst";
import { ALLERGY_STATUS_LABELS } from "@/lib/diet/describe";
import { MEAL_LABELS, isMealSlot } from "@/lib/diet/labels";
import type { CsvCell } from "@/lib/csv/format";
import { describeAuditLog, stringifyAuditData } from "./describe";

/**
 * 操作ログ・提供記録の CSV の、見出しと行。画面と同じ文面（describe.ts）を使い、画面にはない列（JSON）を足す。
 * 行は、DB の行そのまま（unknown）を受け取り、ここで、必要な列だけを取り出す。
 */

type Json = Record<string, unknown>;
const rec = (v: unknown): Json => (typeof v === "object" && v !== null ? (v as Json) : {});
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const maybeText = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

export interface LogCsvContext {
  residentNames: ReadonlyMap<string, string>;
  accountNames: ReadonlyMap<string, string>;
  archive: boolean;
}

export const LOG_CSV_HEADER: readonly string[] = [
  "日時",
  "操作したユーザー",
  "ロール",
  "依頼元の職員",
  "区分",
  "操作内容",
  "利用者",
  "対象の表",
  "操作",
  "保存先",
  "変更内容",
  "変更前(JSON)",
  "変更後(JSON)",
];

export function logCsvRow(raw: unknown, ctx: LogCsvContext): CsvCell[] {
  const row = rec(raw);
  const recordId = maybeText(row.record_id);
  const residentId = maybeText(row.resident_id);
  const d = describeAuditLog(
    { table_name: text(row.table_name), action: text(row.action), old_data: row.old_data, new_data: row.new_data },
    { accountNames: ctx.accountNames, recordId },
  );
  const role = row.actor_role;
  return [
    formatJstTimestamp(maybeText(row.created_at)),
    maybeText(row.actor_name),
    isRole(role) ? ROLE_LABELS[role] : null,
    maybeText(row.staff_name),
    d.categoryLabel,
    d.title,
    residentId ? (ctx.residentNames.get(residentId) ?? "（不明）") : null,
    text(row.table_name),
    text(row.action),
    ctx.archive ? "アーカイブ" : "直近",
    d.changes.map((c) => `${c.label}: ${c.before} → ${c.after}`).join("; "),
    stringifyAuditData(row.old_data),
    stringifyAuditData(row.new_data),
  ];
}

export const MEAL_RECORD_ISSUE_LABELS: Record<string, string> = {
  no_profile: "基本食箋がありません",
  no_portion: "主食の量が未設定です",
  no_grams: "提供量が未設定です",
};

export function mealLabel(meal: string): string {
  if (meal === "snack") return "おやつ";
  return isMealSlot(meal) ? MEAL_LABELS[meal] : meal;
}

export function mealStatusLabel(status: string): string {
  return status === "cancelled" ? "欠食" : "提供";
}

export function allergyStatusLabel(status: string | null): string {
  return status === "unconfirmed" || status === "none" || status === "present" ? ALLERGY_STATUS_LABELS[status] : "";
}

export const MEAL_CSV_HEADER: readonly string[] = [
  "日付",
  "食事",
  "利用者",
  "階",
  "部屋",
  "状態",
  "主食の炊き方",
  "主食の量",
  "米の量（g）",
  "副食",
  "汁物",
  "食具",
  "制限",
  "アレルギーの確認状況",
  "アレルゲン",
  "アレルギーの補足",
  "食札の特記",
  "備考",
  "保存先",
];

const list = (v: unknown): string => (Array.isArray(v) ? v.filter((x) => typeof x === "string").join("、") : "");

export function mealCsvRow(raw: unknown, ctx: { archive: boolean }): CsvCell[] {
  const row = rec(raw);
  const issue = maybeText(row.issue);
  return [
    maybeText(row.meal_date),
    mealLabel(text(row.meal)),
    maybeText(row.resident_name),
    typeof row.floor === "number" ? row.floor : null,
    typeof row.room === "number" ? row.room : null,
    mealStatusLabel(text(row.status)),
    maybeText(row.staple_cooking),
    maybeText(row.staple_portion),
    typeof row.staple_grams === "number" ? row.staple_grams : null,
    maybeText(row.side_form),
    maybeText(row.soup_form),
    list(row.utensils),
    list(row.restrictions),
    allergyStatusLabel(maybeText(row.allergy_status)),
    list(row.allergens),
    maybeText(row.allergy_note),
    maybeText(row.card_note),
    issue ? (MEAL_RECORD_ISSUE_LABELS[issue] ?? issue) : null,
    ctx.archive ? "アーカイブ" : "直近",
  ];
}
