import type { MealSlot } from "@/lib/diet/labels";
import {
  billingDateOfRequest,
  formatMeals,
  formatYearMonthJa,
  formatYen,
  matchesBillingMonth,
  summarizeCancellationFeesByResident,
  type CancellationFeeStatus,
} from "@/lib/requests/cancellation-fee";
import { describeRequestPeriod, REQUEST_KIND_LABELS, type RequestKind } from "@/lib/requests/kinds";

export interface BillingStatementItem {
  billingDate: string;
  periodLabel: string;
  kindLabel: string;
  mealsLabel: string;
  yenLabel: string;
  yen: number | null;
  note: string | null;
}

export interface BillingStatementPage {
  residentId: string;
  residentName: string;
  month: string;
  monthLabel: string;
  issuedDateLabel: string;
  issuerName: string;
  items: BillingStatementItem[];
  totalCount: number;
  totalMeals: number;
  totalYen: number;
  unpricedCount: number;
}

export interface BillingStatementRequestInput {
  id: string;
  resident_id: string;
  kind: RequestKind;
  start_date: string | null;
  start_meal: MealSlot | null;
  end_date: string | null;
  end_meal: MealSlot | null;
  created_at: string;
  cancellation_fee_status: CancellationFeeStatus | null;
  cancellation_fee_meals: number | null;
  cancellation_fee_yen: number | null;
  cancellation_fee_note: string | null;
}

export interface BuildBillingStatementsInput {
  month: string;
  /** 発行日（YYYY-MM-DD、JST） */
  issuedDate: string;
  issuerName: string;
  requests: readonly BillingStatementRequestInput[];
  residentNames: ReadonlyMap<string, string>;
  /** 特定の利用者だけに絞る場合 */
  residentId?: string | null;
}

export interface IssuerSettingsLike {
  facility_name?: string | null;
  name?: string | null;
  kitchen_name?: string | null;
}

/** app_settings から明細の発行元名を決める（施設名 → 事業所名 → 厨房名 → ClothOrder） */
export function resolveIssuerName(settings: IssuerSettingsLike | null | undefined): string {
  const facility = settings?.facility_name?.trim();
  if (facility) return facility;
  const name = settings?.name?.trim();
  if (name) return name;
  const kitchen = settings?.kitchen_name?.trim();
  if (kitchen) return kitchen;
  return "ClothOrder";
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-12-25" -> "2026年12月25日" */
export function formatIssuedDateJa(date: string): string {
  if (!ISO_DATE_RE.test(date)) return date;
  const [y, m, d] = date.split("-").map(Number);
  return `${y}年${m}月${d}日`;
}

/** 利用者別明細 PDF のファイル名 */
export function billingStatementPdfFilename(month: string, residentName?: string | null): string {
  const cleaned = (residentName ?? "").replace(/[\r\n\t/\\:*?"<>|]/g, "").trim();
  return cleaned ? `追加食費明細-${month}-${cleaned}.pdf` : `追加食費明細-${month}.pdf`;
}

/**
 * キャンセル料あり（incurred）の依頼から、対象月の利用者別請求明細ページ配列を作る。
 * 利用者は氏名順（ja）、各利用者内の明細は対象日昇順（同日は作成日時昇順）。
 */
export function buildBillingStatementPages(input: BuildBillingStatementsInput): BillingStatementPage[] {
  const { month, issuedDate, issuerName, requests, residentNames, residentId } = input;

  const filtered = requests.filter((r) => {
    if (r.cancellation_fee_status !== "incurred") return false;
    if (residentId && r.resident_id !== residentId) return false;
    return matchesBillingMonth(r, month);
  });

  if (filtered.length === 0) return [];

  const views = filtered.map((request) => ({
    request,
    residentName: residentNames.get(request.resident_id) ?? "（不明）",
  }));

  const summaries = summarizeCancellationFeesByResident(views);
  const monthLabel = `${formatYearMonthJa(month)}分`;
  const issuedDateLabel = formatIssuedDateJa(issuedDate);

  return summaries.map((summary) => {
    const sortedItems = [...summary.items].sort((a, b) => {
      const dateA = billingDateOfRequest(a.request);
      const dateB = billingDateOfRequest(b.request);
      return (
        dateA.localeCompare(dateB) ||
        a.request.created_at.localeCompare(b.request.created_at) ||
        a.request.id.localeCompare(b.request.id)
      );
    });

    const items: BillingStatementItem[] = sortedItems.map(({ request: r }) => ({
      billingDate: billingDateOfRequest(r),
      periodLabel: describeRequestPeriod(r),
      kindLabel: REQUEST_KIND_LABELS[r.kind],
      mealsLabel: formatMeals(r.cancellation_fee_meals),
      yenLabel: formatYen(r.cancellation_fee_yen),
      yen: r.cancellation_fee_yen,
      note: r.cancellation_fee_note,
    }));

    return {
      residentId: summary.residentId,
      residentName: summary.residentName,
      month,
      monthLabel,
      issuedDateLabel,
      issuerName,
      items,
      totalCount: summary.count,
      totalMeals: summary.totalMeals,
      totalYen: summary.totalYen,
      unpricedCount: summary.unpricedCount,
    };
  });
}
