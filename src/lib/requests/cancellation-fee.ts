import { toJstDateString } from "@/lib/dates/jst";
import type { ErrorCode } from "@/lib/flash-messages";

export const CANCELLATION_FEE_STATUSES = ["checking", "none", "incurred"] as const;
export type CancellationFeeStatus = (typeof CANCELLATION_FEE_STATUSES)[number];

export const CANCELLATION_FEE_STATUS_LABELS: Record<CancellationFeeStatus, string> = {
  checking: "確認中",
  none: "キャンセル料なし",
  incurred: "キャンセル料あり",
};

export const CANCELLATION_FEE_MIN_MEALS = 1;
export const CANCELLATION_FEE_MAX_MEALS = 100;
export const CANCELLATION_FEE_MIN_YEN = 0;
export const CANCELLATION_FEE_MAX_YEN = 1_000_000;
export const CANCELLATION_FEE_MAX_NOTE_LENGTH = 1000;

export function isCancellationFeeStatus(value: unknown): value is CancellationFeeStatus {
  return typeof value === "string" && (CANCELLATION_FEE_STATUSES as readonly string[]).includes(value);
}

export interface CancellationFeeRawInput {
  status?: string | null;
  meals?: string | null;
  yen?: string | null;
  note?: string | null;
}

export interface ParsedCancellationFee {
  status: CancellationFeeStatus | null;
  meals: number | null;
  yen: number | null;
  note: string | null;
}

export type CancellationFeeParseResult =
  | { ok: true; value: ParsedCancellationFee }
  | { ok: false; errorCode: ErrorCode };

function normalizeFullWidthDigits(value: string): string {
  return value.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

function parseOptionalMeals(raw: string | null | undefined): { ok: true; value: number | null } | { ok: false } {
  const trimmed = (raw ?? "").trim();
  if (trimmed === "") return { ok: true, value: null };
  const normalized = normalizeFullWidthDigits(trimmed);
  if (!/^\d+$/.test(normalized)) return { ok: false };
  const n = Number(normalized);
  if (!Number.isSafeInteger(n) || n < CANCELLATION_FEE_MIN_MEALS || n > CANCELLATION_FEE_MAX_MEALS) {
    return { ok: false };
  }
  return { ok: true, value: n };
}

function parseOptionalYen(raw: string | null | undefined): { ok: true; value: number | null } | { ok: false } {
  const trimmed = (raw ?? "").trim();
  if (trimmed === "") return { ok: true, value: null };
  const normalized = normalizeFullWidthDigits(trimmed).replace(/[，,]/g, "");
  if (!/^\d+$/.test(normalized)) return { ok: false };
  const n = Number(normalized);
  if (!Number.isSafeInteger(n) || n < CANCELLATION_FEE_MIN_YEN || n > CANCELLATION_FEE_MAX_YEN) {
    return { ok: false };
  }
  return { ok: true, value: n };
}

function parseOptionalNote(raw: string | null | undefined): { ok: true; value: string | null } | { ok: false } {
  const trimmed = (raw ?? "").trim();
  if (trimmed === "") return { ok: true, value: null };
  if (trimmed.length > CANCELLATION_FEE_MAX_NOTE_LENGTH) return { ok: false };
  return { ok: true, value: trimmed };
}

/**
 * フォーム等から受け取ったキャンセル料の入力値を検証・正規化する。
 * - status が空/null: すべての項目を null にクリア
 * - status が "checking" | "none": meals・yen を null にクリア、note はトリム（<= 1000 文字）
 * - status が "incurred": meals (1..100)・yen (0..1,000,000, カンマ許容)・note (<= 1000 文字) を検証
 */
export function parseCancellationFeeInput(raw: CancellationFeeRawInput): CancellationFeeParseResult {
  const rawStatus = (raw.status ?? "").trim();
  if (rawStatus === "") {
    return { ok: true, value: { status: null, meals: null, yen: null, note: null } };
  }
  if (!isCancellationFeeStatus(rawStatus)) {
    return { ok: false, errorCode: "invalid_fee_status" };
  }

  const note = parseOptionalNote(raw.note);
  if (!note.ok) {
    return { ok: false, errorCode: "invalid_fee_note" };
  }

  if (rawStatus !== "incurred") {
    return {
      ok: true,
      value: {
        status: rawStatus,
        meals: null,
        yen: null,
        note: note.value,
      },
    };
  }

  const meals = parseOptionalMeals(raw.meals);
  if (!meals.ok) {
    return { ok: false, errorCode: "invalid_fee_meals" };
  }

  const yen = parseOptionalYen(raw.yen);
  if (!yen.ok) {
    return { ok: false, errorCode: "invalid_fee_yen" };
  }

  return {
    ok: true,
    value: {
      status: "incurred",
      meals: meals.value,
      yen: yen.value,
      note: note.value,
    },
  };
}

// ------------------------------------------------------------
// 請求対象月（YYYY-MM、日本時間基準）
// ------------------------------------------------------------

const YEAR_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** YYYY-MM 形式の妥当な年月か */
export function isValidYearMonth(ym: string): boolean {
  return YEAR_MONTH_RE.test(ym);
}

/** YYYY-MM の 1 か月前を返す（例: "2026-01" -> "2025-12"）。不正な形式は例外 */
export function previousYearMonth(ym: string): string {
  if (!isValidYearMonth(ym)) {
    throw new RangeError(`年月は YYYY-MM 形式で指定してください: ${ym}`);
  }
  const year = Number(ym.slice(0, 4));
  const month = Number(ym.slice(5, 7));
  if (month === 1) {
    return `${String(year - 1).padStart(4, "0")}-12`;
  }
  return `${String(year).padStart(4, "0")}-${String(month - 1).padStart(2, "0")}`;
}

/**
 * 月次見直しの既定の対象月（JST）。
 * 月初（JST 1〜10 日）は前月締め・請求の確認が主なため先月を既定にし、11 日以降は当月を返す。
 */
export function defaultBillingMonth(now: Date = new Date()): string {
  const jstDate = toJstDateString(now);
  const currentYm = jstDate.slice(0, 7);
  const day = Number(jstDate.slice(8, 10));
  return day <= 10 ? previousYearMonth(currentYm) : currentYm;
}

/** JST 基準の今月と先月（YYYY-MM） */
export function currentAndPreviousBillingMonths(now: Date = new Date()): { current: string; previous: string } {
  const current = toJstDateString(now).slice(0, 7);
  return { current, previous: previousYearMonth(current) };
}

/** "2026-12" -> "2026年12月"（不正な文字列はそのまま返す） */
export function formatYearMonthJa(ym: string): string {
  if (!isValidYearMonth(ym)) return ym;
  return `${Number(ym.slice(0, 4))}年${Number(ym.slice(5, 7))}月`;
}

export interface BillingDateRequestLike {
  start_date: string | null;
  end_date: string | null;
  created_at: string;
}

/** 依頼の請求基準日（YYYY-MM-DD、JST）。start_date ?? end_date ?? JST(created_at) */
export function billingDateOfRequest(r: BillingDateRequestLike): string {
  if (r.start_date) return r.start_date;
  if (r.end_date) return r.end_date;
  return toJstDateString(new Date(r.created_at));
}

/** 依頼の請求基準日が指定の YYYY-MM に一致するか */
export function matchesBillingMonth(r: BillingDateRequestLike, ym: string): boolean {
  if (!isValidYearMonth(ym)) return false;
  return billingDateOfRequest(r).slice(0, 7) === ym;
}

// ------------------------------------------------------------
// 表示・利用者別集計
// ------------------------------------------------------------

/** 金額の表示（例: 1200 -> "¥1,200", null -> "未入力"） */
export function formatYen(yen: number | null): string {
  if (yen === null) return "未入力";
  return `¥${yen.toLocaleString("ja-JP")}`;
}

/** 対象食数の表示（例: 2 -> "2 食", null -> "—"） */
export function formatMeals(meals: number | null): string {
  if (meals === null) return "—";
  return `${meals} 食`;
}

export interface CancellationFeeSummaryItemLike {
  request: {
    resident_id: string;
    cancellation_fee_status: CancellationFeeStatus | null;
    cancellation_fee_meals: number | null;
    cancellation_fee_yen: number | null;
  };
  residentName: string;
}

export interface ResidentCancellationFeeSummary<T extends CancellationFeeSummaryItemLike> {
  residentId: string;
  residentName: string;
  count: number;
  totalMeals: number;
  totalYen: number;
  unpricedCount: number;
  items: T[];
}

/**
 * キャンセル料あり（incurred）の依頼を利用者ごとに集計し、氏名順（ja）で返す。
 */
export function summarizeCancellationFeesByResident<T extends CancellationFeeSummaryItemLike>(
  views: readonly T[],
): ResidentCancellationFeeSummary<T>[] {
  const byResident = new Map<string, ResidentCancellationFeeSummary<T>>();

  for (const view of views) {
    const req = view.request;
    if (req.cancellation_fee_status !== "incurred") continue;

    let entry = byResident.get(req.resident_id);
    if (!entry) {
      entry = {
        residentId: req.resident_id,
        residentName: view.residentName,
        count: 0,
        totalMeals: 0,
        totalYen: 0,
        unpricedCount: 0,
        items: [],
      };
      byResident.set(req.resident_id, entry);
    }

    entry.count += 1;
    if (req.cancellation_fee_meals !== null) {
      entry.totalMeals += req.cancellation_fee_meals;
    }
    if (req.cancellation_fee_yen !== null) {
      entry.totalYen += req.cancellation_fee_yen;
    } else {
      entry.unpricedCount += 1;
    }
    entry.items.push(view);
  }

  return [...byResident.values()].sort(
    (a, b) => a.residentName.localeCompare(b.residentName, "ja") || a.residentId.localeCompare(b.residentId),
  );
}
