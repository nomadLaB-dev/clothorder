import type { NextRequest } from "next/server";
import { hasPermission } from "@/lib/auth/permissions";
import { requireAuth } from "@/lib/auth/profile";
import { toJstDateString } from "@/lib/dates/jst";
import type { Row } from "@/lib/db-types";
import { pdfErrorResponse, pdfResponse } from "@/lib/pdf/response";
import { defaultBillingMonth, isValidYearMonth, matchesBillingMonth } from "@/lib/requests/cancellation-fee";
import { createClient } from "@/lib/supabase/server";
import { renderCancellationFeePdf } from "./cancellation-fee-pdf-document";
import {
  billingStatementPdfFilename,
  buildBillingStatementPages,
  resolveIssuerName,
  type BillingStatementRequestInput,
} from "./cancellation-fee-pdf-model";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BATCH_SIZE = 1000;

type SelectedRequest = Pick<
  Row<"requests">,
  | "id"
  | "resident_id"
  | "kind"
  | "start_date"
  | "start_meal"
  | "end_date"
  | "end_meal"
  | "created_at"
  | "cancellation_fee_status"
  | "cancellation_fee_meals"
  | "cancellation_fee_yen"
  | "cancellation_fee_note"
>;

/**
 * 利用者別の食費追加請求明細書（キャンセル料等）PDF（A4・1利用者1ページ）。
 *
 *   ?month=YYYY-MM          省略・不正時は defaultBillingMonth()
 *   ?residentId=<uuid>      任意。指定時はその利用者のみ（不正な UUID は 400）
 */
export async function GET(request: NextRequest) {
  // 未ログインは /login、無効なアカウントは /no-access へ（redirect は例外で飛ぶため try の外）
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "viewCancellationFees")) {
    return pdfErrorResponse(403, "キャンセル料明細の PDF を発行する権限がありません。");
  }

  const params = request.nextUrl.searchParams;
  const rawMonth = params.get("month") ?? "";
  const month = isValidYearMonth(rawMonth) ? rawMonth : defaultBillingMonth();

  const rawResidentId = params.get("residentId");
  let residentId: string | null = null;
  if (rawResidentId !== null && rawResidentId !== "") {
    if (!UUID_RE.test(rawResidentId)) {
      return pdfErrorResponse(400, "利用者の指定が正しくありません。");
    }
    residentId = rawResidentId;
  }

  try {
    const supabase = await createClient();

    const settingsPromise = supabase.from("app_settings").select("facility_name, kitchen_name, name").maybeSingle();

    const allRequests: SelectedRequest[] = [];
    for (let offset = 0; ; offset += BATCH_SIZE) {
      let query = supabase
        .from("requests")
        .select(
          "id, resident_id, kind, start_date, start_meal, end_date, end_meal, created_at, cancellation_fee_status, cancellation_fee_meals, cancellation_fee_yen, cancellation_fee_note",
        )
        .eq("cancellation_fee_status", "incurred")
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + BATCH_SIZE - 1);

      if (residentId) {
        query = query.eq("resident_id", residentId);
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

    const settingsRes = await settingsPromise;
    if (settingsRes.error) {
      const err = new Error("app_settings_query_failed");
      (err as Error & { code?: string }).code = settingsRes.error.code;
      throw err;
    }

    const matching = allRequests.filter((r) => matchesBillingMonth(r, month));
    if (matching.length === 0) {
      return pdfErrorResponse(404, "指定された条件に該当するキャンセル料の明細がありません。");
    }

    const residentIds = [...new Set(matching.map((r) => r.resident_id))];
    const { data: residents, error: residentsError } = await supabase
      .from("residents")
      .select("id, name")
      .in("id", residentIds);

    if (residentsError) {
      const err = new Error("residents_query_failed");
      (err as Error & { code?: string }).code = residentsError.code;
      throw err;
    }

    const residentNames = new Map((residents ?? []).map((r) => [r.id, r.name]));
    const pages = buildBillingStatementPages({
      month,
      issuedDate: toJstDateString(),
      issuerName: resolveIssuerName(settingsRes.data),
      requests: matching as BillingStatementRequestInput[],
      residentNames,
      residentId,
    });

    if (pages.length === 0) {
      return pdfErrorResponse(404, "指定された条件に該当するキャンセル料の明細がありません。");
    }

    const pdf = await renderCancellationFeePdf(pages);
    const filename = billingStatementPdfFilename(month, residentId ? pages[0].residentName : null);
    return pdfResponse(pdf, filename);
  } catch (error) {
    const errInfo =
      error instanceof Error
        ? { name: error.name, code: (error as { code?: unknown }).code }
        : { name: typeof error };
    console.error("追加食費明細の PDF を作れませんでした", errInfo);
    return pdfErrorResponse(500, "明細の PDF を作れませんでした。しばらくしてから、もう一度お試しください。");
  }
}
