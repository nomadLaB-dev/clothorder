import type { NextRequest } from "next/server";
import { hasPermission } from "@/lib/auth/permissions";
import { requireAuth } from "@/lib/auth/profile";
import { csvErrorResponse, csvResponse } from "@/lib/csv/response";
import type { Row } from "@/lib/db-types";
import {
  billingDateOfRequest,
  CANCELLATION_FEE_STATUS_LABELS,
  defaultBillingMonth,
  isValidYearMonth,
  matchesBillingMonth,
} from "@/lib/requests/cancellation-fee";
import {
  buildCancellationFeeCsv,
  cancellationFeeCsvFilename,
  formatDeadlineStatusCsvLabel,
  type CancellationFeeCsvRow,
} from "@/lib/requests/cancellation-fee-csv";
import { describeRequestPeriod, REQUEST_KIND_LABELS } from "@/lib/requests/kinds";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type StatusFilter = "incurred" | "checking" | "none" | "all";

const BATCH_SIZE = 1000;

function parseStatusFilter(raw: string | null): StatusFilter {
  if (raw === "all" || raw === "checking" || raw === "none" || raw === "incurred") {
    return raw;
  }
  return "incurred";
}

type SelectedRequest = Pick<
  Row<"requests">,
  | "id"
  | "resident_id"
  | "kind"
  | "start_date"
  | "start_meal"
  | "end_date"
  | "end_meal"
  | "deadline_status"
  | "created_at"
  | "cancellation_fee_status"
  | "cancellation_fee_meals"
  | "cancellation_fee_yen"
  | "cancellation_fee_note"
  | "cancellation_fee_updated_at"
  | "cancellation_fee_updated_by"
>;

/**
 * キャンセル料・月次見直し一覧の CSV。
 *
 *   ?month=YYYY-MM                       省略・不正時は defaultBillingMonth()
 *   ?status=incurred|checking|none|all   既定は incurred
 */
export async function GET(request: NextRequest) {
  // 未ログインは /login、無効なアカウントは /no-access へ（redirect は例外で飛ぶため try の外）
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "viewCancellationFees")) {
    return csvErrorResponse(403, "キャンセル料一覧を出力する権限がありません。");
  }

  const params = request.nextUrl.searchParams;
  const rawMonth = params.get("month") ?? "";
  const month = isValidYearMonth(rawMonth) ? rawMonth : defaultBillingMonth();
  const status = parseStatusFilter(params.get("status"));

  try {
    const supabase = await createClient();
    const allRequests: SelectedRequest[] = [];

    for (let offset = 0; ; offset += BATCH_SIZE) {
      let query = supabase
        .from("requests")
        .select(
          "id, resident_id, kind, start_date, start_meal, end_date, end_meal, deadline_status, created_at, cancellation_fee_status, cancellation_fee_meals, cancellation_fee_yen, cancellation_fee_note, cancellation_fee_updated_at, cancellation_fee_updated_by",
        )
        .not("cancellation_fee_status", "is", null)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + BATCH_SIZE - 1);

      if (status !== "all") {
        query = query.eq("cancellation_fee_status", status);
      }

      const { data, error } = await query;
      if (error) {
        const err = new Error("requests_query_failed");
        (err as Error & { code?: string }).code = error.code;
        throw err;
      }
      const batch = (data ?? []) as SelectedRequest[];
      allRequests.push(...batch);
      if (batch.length < BATCH_SIZE) break;
    }

    const filtered = allRequests.filter(
      (r) =>
        r.cancellation_fee_status !== null &&
        (status === "all" || r.cancellation_fee_status === status) &&
        matchesBillingMonth(r, month),
    );

    const residentIds = [...new Set(filtered.map((r) => r.resident_id))];
    const updaterIds = [
      ...new Set(filtered.map((r) => r.cancellation_fee_updated_by).filter((id): id is string => id !== null)),
    ];

    const [residentsRes, profilesRes] = await Promise.all([
      residentIds.length > 0
        ? supabase.from("residents").select("id, name").in("id", residentIds)
        : Promise.resolve({ data: [], error: null }),
      updaterIds.length > 0
        ? supabase.from("profiles").select("id, display_name").in("id", updaterIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (residentsRes.error) {
      const err = new Error("residents_query_failed");
      (err as Error & { code?: string }).code = residentsRes.error.code;
      throw err;
    }
    if (profilesRes.error) {
      const err = new Error("profiles_query_failed");
      (err as Error & { code?: string }).code = profilesRes.error.code;
      throw err;
    }

    const residentNames = new Map((residentsRes.data ?? []).map((r) => [r.id, r.name]));
    const profileNames = new Map((profilesRes.data ?? []).map((p) => [p.id, p.display_name]));

    const rowsWithSortKey = filtered.map((r) => {
      const billingDate = billingDateOfRequest(r);
      const residentName = residentNames.get(r.resident_id) ?? "（不明）";
      const feeStatus = r.cancellation_fee_status!;
      const csvRowData: CancellationFeeCsvRow = {
        billingDate,
        periodLabel: describeRequestPeriod(r),
        residentName,
        kindLabel: REQUEST_KIND_LABELS[r.kind],
        deadlineLabel: formatDeadlineStatusCsvLabel(r.deadline_status),
        feeStatusLabel: CANCELLATION_FEE_STATUS_LABELS[feeStatus],
        meals: r.cancellation_fee_meals,
        yen: r.cancellation_fee_yen,
        note: r.cancellation_fee_note,
        createdAt: r.created_at,
        updatedAt: r.cancellation_fee_updated_at,
        updatedByName: r.cancellation_fee_updated_by ? (profileNames.get(r.cancellation_fee_updated_by) ?? null) : null,
      };
      return {
        id: r.id,
        billingDate,
        residentName,
        createdAt: r.created_at,
        csvRowData,
      };
    });

    rowsWithSortKey.sort(
      (a, b) =>
        a.billingDate.localeCompare(b.billingDate) ||
        a.residentName.localeCompare(b.residentName, "ja") ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id),
    );

    const csv = buildCancellationFeeCsv(
      month,
      rowsWithSortKey.map((x) => x.csvRowData),
    );
    const bytes = new TextEncoder().encode(csv);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });

    return csvResponse(stream, cancellationFeeCsvFilename(month));
  } catch (error) {
    const errInfo =
      error instanceof Error
        ? { name: error.name, code: (error as { code?: unknown }).code }
        : { name: typeof error };
    console.error("キャンセル料一覧の CSV を作れませんでした", errInfo);
    return csvErrorResponse(500, "CSV を作れませんでした。しばらくしてから、もう一度お試しください。");
  }
}
