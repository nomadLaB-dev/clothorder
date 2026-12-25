import type { NextRequest } from "next/server";
import { hasPermission } from "@/lib/auth/permissions";
import { requireAuth } from "@/lib/auth/profile";
import { loadCardPlan, pickEntries } from "@/lib/cards/queries";
import { parseCardPrintSearchParams } from "@/lib/cards/print-params";
import { toJstDateString } from "@/lib/dates/jst";
import { pdfErrorResponse, pdfResponse } from "@/lib/pdf/response";
import { renderCardsPdf } from "./cards-pdf-document";

export const dynamic = "force-dynamic";

/**
 * 食札の PDF（A4。札の寸法どおり、mm で配置する）。選んだ利用者の札を、用紙に割り付ける。
 *
 *   ?id=…（複数） ?date=YYYY-MM-DD ?layout=three|two ?template=a4-eighth|tag-45x60
 *
 * 権限は、食札の印刷と同じ（厨房・システム管理者）。札の内容は、画面（/cards/print）と同じ関数で、
 * 食箋から作る。食箋が不完全な札は、これまでどおり除く。
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageCards")) {
    return pdfErrorResponse(403, "食札を印刷する権限がありません。");
  }

  const { ids, from, layout, template } = parseCardPrintSearchParams(request.nextUrl.searchParams, toJstDateString());

  try {
    const { plan } = await loadCardPlan({ from });
    const entries = pickEntries(plan, ids).filter((e) => !e.issue);
    if (entries.length === 0) {
      return pdfErrorResponse(404, "印刷する札が選ばれていません（または、食箋が不完全です）。");
    }
    const pdf = await renderCardsPdf({
      cards: entries.map((e) => e.content),
      layout,
      template,
      title: `食札 ${from}（${entries.length} 枚）`,
    });
    return pdfResponse(pdf, `食札_${from}_${entries.length}枚.pdf`);
  } catch (error) {
    console.error("食札の PDF を作れませんでした", error);
    return pdfErrorResponse(500, "食札の PDF を作れませんでした。しばらくしてから、もう一度お試しください。");
  }
}
