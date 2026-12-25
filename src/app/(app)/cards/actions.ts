"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Json } from "@/lib/database.types";
import { friendlyDbError } from "@/lib/db-errors";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { cardKey } from "@/lib/cards/content";
import { loadCardPlan, pickEntries } from "@/lib/cards/queries";
import { parseDateOr, toJstDateString } from "@/lib/dates/jst";
import { createClient } from "@/lib/supabase/server";

export interface RecordState {
  error: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CARD_PRINTS = 200;

/**
 * 「印刷した」と記録する（厨房・システム管理者）。
 * 画面から届いた内容は信用せず、サーバー側で食箋から札の内容を作り直して記録する。
 * 印刷した画面の札（keys）と、いま作り直した札が違うとき（印刷のあとに食箋が承認された等）は、記録しない。
 */
export async function recordCardPrintsAction(_prev: RecordState, formData: FormData): Promise<RecordState> {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageCards")) return { error: "食札を記録する権限がありません。" };

  const uniqueIds = [
    ...new Set(formData.getAll("id").filter((v): v is string => typeof v === "string" && UUID_RE.test(v))),
  ];
  if (uniqueIds.length === 0) return { error: "記録する札がありません。" };
  if (uniqueIds.length > MAX_CARD_PRINTS) return { error: "一度に記録できる食札が多すぎます（200 枚まで）。" };
  const from = parseDateOr(formData.get("from"), toJstDateString());

  const { plan } = await loadCardPlan({ from });
  const entries = pickEntries(plan, new Set(uniqueIds));
  if (entries.length !== uniqueIds.length) {
    return { error: "対象の利用者の一部が、いま入所中ではないか、見つかりません。もう一度、一覧から選び直してください。" };
  }

  for (const e of entries) {
    const seen = formData.get(`key:${e.resident.id}`);
    if (typeof seen !== "string" || seen !== cardKey(e.content)) {
      return { error: "印刷したあとに、食箋が変わった利用者がいます。もう一度、一覧から選んで、印刷し直してください。" };
    }
    if (e.issue) {
      return { error: `${e.resident.name} さんの食箋が不完全なため、記録できません。` };
    }
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_card_prints", {
    p_prints: entries.map((e) => ({
      resident_id: e.resident.id,
      effective_from: e.since ?? from,
      content: e.content,
      content_key: cardKey(e.content),
    })) as unknown as Json,
  });
  if (error) return { error: friendlyDbError(error) };

  const recordedCount = typeof data === "number" && Number.isInteger(data) && data > 0 ? data : entries.length;
  revalidatePath("/cards");
  redirect(`/cards?recorded=${recordedCount}`);
}
