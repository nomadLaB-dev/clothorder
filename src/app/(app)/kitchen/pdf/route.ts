import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth/profile";
import { parseDateOr, toJstDateString } from "@/lib/dates/jst";
import { loadDayPlatingRoster, loadDaySummary } from "@/lib/meals/queries";
import { termsFor } from "@/lib/terms/terms";
import { pdfErrorResponse, pdfResponse } from "@/lib/pdf/response";
import { parseMealFocus, parsePdfScope, parseRosterSort } from "../kitchen-url";
import { renderKitchenPdf } from "./kitchen-pdf-document";
import { buildKitchenPdfModel } from "./kitchen-pdf-model";

export const dynamic = "force-dynamic";

/**
 * 調理指示書の PDF（A4）。画面（/kitchen）と同じデータ・同じ集計から、固定のレイアウトで作る。
 *
 *   ?date=YYYY-MM-DD   省略は今日（JST）
 *   ?meal=…            画面の食事のタブ（all / asa / hiru / snack / yoru）。省略は全食
 *   ?sort=floor        階別。省略は部屋順
 *   ?scope=all         全体（全食 + おやつ）。meal は無視する
 *
 * 画面の「検索・絞り込み」は、ブラウザだけの状態なので、PDF には反映しない（全員を出す）。
 * 権限は、画面と同じ（ログイン中の、有効なユーザー）。データの範囲は、DB の RLS で決まる。
 */
export async function GET(request: NextRequest) {
  // 未ログインは /login、無効なアカウントは /no-access へ（redirect は、例外で飛ぶので、try の外）
  const auth = await requireAuth();
  const instruction = termsFor(auth.profile.role).instruction;

  const params = request.nextUrl.searchParams;
  const today = toJstDateString();
  const date = parseDateOr(params.get("date"), today);

  try {
    const [day, roster] = await Promise.all([loadDaySummary(date), loadDayPlatingRoster(date)]);
    const model = buildKitchenPdfModel({
      date,
      today,
      focus: parseMealFocus(params.get("meal") ?? undefined),
      sort: parseRosterSort(params.get("sort") ?? undefined),
      scope: parsePdfScope(params.get("scope") ?? undefined),
      day,
      roster,
      documentName: instruction,
    });
    const pdf = await renderKitchenPdf(model);
    return pdfResponse(pdf, model.fileName);
  } catch (error) {
    console.error(`${instruction} PDF を作れませんでした`, error);
    return pdfErrorResponse(500, `${instruction}書の PDF を作れませんでした。しばらくしてから、もう一度お試しください。`);
  }
}
