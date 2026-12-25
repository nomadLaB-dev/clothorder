import "server-only";
import type { MealSlot } from "@/lib/diet/labels";
import { loadMasters, toLookup } from "@/lib/diet/queries";
import type { NotificationKind } from "@/lib/notifications/describe";
import {
  billingDateOfRequest,
  formatMeals,
  isValidYearMonth,
  type CancellationFeeStatus,
} from "@/lib/requests/cancellation-fee";
import { describeRequestChange, describeRequestPayload, diffRequestLines, type DiffRow } from "@/lib/requests/describe";
import { describeRequestPeriod, REQUEST_KIND_LABELS, type RequestKind } from "@/lib/requests/kinds";
import { loadRequestBefores } from "@/lib/requests/queries";
import { createClient } from "@/lib/supabase/server";
import { buildChangeMessage, detailUrl, resolveBaseUrl, type SlackMessage } from "./blocks";
import { describeChange } from "./message";
import { loadWebhookUrl } from "./webhook";

const TIMEOUT_MS = 3000;

/** Incoming Webhook へ送る。未設定なら、何もしない。失敗しても、例外は投げない（依頼の送信は、成功のまま） */
export async function postToSlack(message: SlackMessage, webhookUrl: string | null | undefined): Promise<boolean> {
  if (!webhookUrl) return false;
  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error(`Slack への通知に失敗しました（HTTP ${res.status}）`);
      return false;
    }
    return true;
  } catch (e) {
    // 氏名などの個人情報は、ログに出さない（エラーの種類だけ）
    console.error("Slack への通知に失敗しました", e instanceof Error ? e.name : "unknown");
    return false;
  }
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

interface LoadedRows {
  rows: DiffRow[] | null;
  hasBefore: boolean;
}

/**
 * 変更内容の行を読む。依頼画面の「変更前 → 変更後」と同じ仕組み（describeRequestChange）を使う。
 *   ・基本食箋・期間限定: 変更前は、いまの食箋（承認待ちなので）
 *   ・アレルギー: 変更前後は、変更の履歴（resident_allergy_history）から
 *   ・変更前が分からない・前後を比べる意味がない種類: 変更後だけ
 */
async function loadChangeRows(supabase: Supabase, requestId: string, kind: NotificationKind): Promise<LoadedRows> {
  const lookup = toLookup(await loadMasters(supabase));

  if (kind === "allergy_changed") {
    const { data: h } = await supabase
      .from("resident_allergy_history")
      .select("before, after")
      .eq("request_id", requestId)
      .order("changed_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!h) return { rows: null, hasBefore: false };
    if (h.before) {
      const rows = describeRequestChange("allergy_change", { allergy: h.after }, { allergy: h.before }, lookup);
      if (rows) return { rows, hasBefore: true };
    }
    return { rows: diffRequestLines([], describeRequestPayload("allergy_change", { allergy: h.after }, lookup)), hasBefore: false };
  }

  const { data: request } = await supabase.from("requests").select("*").eq("id", requestId).maybeSingle();
  if (!request) return { rows: null, hasBefore: false };
  const view = { request, residentName: "", createdByName: null, requestedByName: null, reviewedByName: null };
  const before = (await loadRequestBefores([view])).get(request.id);
  const changed = describeRequestChange(request.kind, request.payload, before, lookup);
  if (changed) return { rows: changed, hasBefore: true };
  return { rows: diffRequestLines([], describeRequestPayload(request.kind, request.payload, lookup)), hasBefore: false };
}

/**
 * 依頼を送った直後に、その依頼で作られた通知（notifications）を、Slack に送る。
 * 呼び出し側の Server Action が、DB の RPC に成功したあとで呼ぶ（next/server の after() の中）。
 * 文面は、「@channel／見出し／対象者／変更日／変更内容」（blocks.ts の buildChangeMessage）。
 * 変更内容を読めなくても、見出し・対象者・変更日だけで、送る（通知は落とさない）。
 */
export async function notifySlackForRequest(requestId: string): Promise<void> {
  try {
    const webhookUrl = await loadWebhookUrl();
    if (!webhookUrl) return;
    const supabase = await createClient();
    const { data: rows, error } = await supabase.rpc("notification_for_request", { p_request_id: requestId });
    const n = rows?.[0];
    if (error || !n) return;
    const kind = n.kind as NotificationKind;

    const [resident, loaded] = await Promise.all([
      supabase.from("residents").select("name").eq("id", n.resident_id).maybeSingle(),
      loadChangeRows(supabase, requestId, kind).catch((): LoadedRows => ({ rows: null, hasBefore: false })),
    ]);

    const content = describeChange({ kind, payload: n.payload, rows: loaded.rows, hasBefore: loaded.hasBefore });
    // 「詳細」は、依頼なら依頼の一覧、それ以外は、利用者の画面（通知画面と同じ行き先）
    const href = kind === "request_received" ? "/requests" : `/residents/${n.resident_id}`;
    await postToSlack(
      buildChangeMessage({
        ...content,
        residentName: resident.data?.name ?? "（不明）",
        detailUrl: detailUrl(resolveBaseUrl(process.env), href),
      }),
      webhookUrl,
    );
  } catch (e) {
    console.error("Slack への通知の準備に失敗しました", e instanceof Error ? e.name : "unknown");
  }
}

/** 新規入所（submit_new_resident は、利用者の ID を返す）: その利用者の、最新の入所の依頼を引いて、通知する */
export async function notifySlackForAdmission(residentId: string): Promise<void> {
  if (!(await loadWebhookUrl())) return;
  const supabase = await createClient();
  const { data } = await supabase
    .from("requests")
    .select("id")
    .eq("resident_id", residentId)
    .eq("kind", "admission")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (data) await notifySlackForRequest(data.id);
}

export interface CancellationFeeMessageInput {
  residentName: string;
  kind: RequestKind;
  startDate: string | null;
  startMeal: MealSlot | null;
  endDate: string | null;
  endMeal: MealSlot | null;
  createdAt: string;
  meals: number | null;
  yen: number | null;
  note: string | null;
  baseUrl?: string;
}

/** キャンセル料発生の通知を Slack のメッセージにする（純粋関数） */
export function buildCancellationFeeMessage(input: CancellationFeeMessageInput): SlackMessage {
  const period = describeRequestPeriod({
    kind: input.kind,
    start_date: input.startDate,
    start_meal: input.startMeal,
    end_date: input.endDate,
    end_meal: input.endMeal,
  });
  const lines: string[] = [`依頼の種類：${REQUEST_KIND_LABELS[input.kind]}`];
  if (input.meals !== null) {
    lines.push(`対象食数：${formatMeals(input.meals)}`);
  }
  lines.push(input.yen !== null ? `金額：${input.yen.toLocaleString("ja-JP")} 円` : "金額未入力");
  const trimmedNote = input.note?.trim();
  if (trimmedNote) {
    lines.push(`メモ：${trimmedNote}`);
  }

  const month = billingDateOfRequest({
    start_date: input.startDate,
    end_date: input.endDate,
    created_at: input.createdAt,
  }).slice(0, 7);
  const href = isValidYearMonth(month)
    ? `/requests/cancellation-fees?month=${month}`
    : "/requests/cancellation-fees";

  return buildChangeMessage({
    title: "キャンセル料が発生しました",
    danger: true,
    residentName: input.residentName,
    changeDate: period === "—" ? null : period,
    lines,
    detailUrl: detailUrl(input.baseUrl, href),
  });
}

interface RequestWithCancellationFee {
  id: string;
  resident_id: string;
  kind: RequestKind;
  start_date: string | null;
  start_meal: MealSlot | null;
  end_date: string | null;
  end_meal: MealSlot | null;
  created_at: string;
  cancellation_fee_status?: CancellationFeeStatus | null;
  cancellation_fee_meals?: number | null;
  cancellation_fee_yen?: number | null;
  cancellation_fee_note?: string | null;
}

/**
 * キャンセル料が「発生あり（incurred）」として記録された依頼を Slack に通知する。
 * Webhook 未設定・対象外ステータス・失敗時は例外を投げず、個人情報もログに出さない。
 */
export async function notifySlackForCancellationFee(requestId: string): Promise<void> {
  try {
    const webhookUrl = await loadWebhookUrl();
    if (!webhookUrl) return;

    const supabase = await createClient();
    const { data: req, error } = await supabase
      .from("requests")
      .select("*")
      .eq("id", requestId)
      .maybeSingle();
    if (error || !req) return;

    const r = req as RequestWithCancellationFee;
    if (r.cancellation_fee_status !== "incurred") return;

    const { data: resident } = await supabase
      .from("residents")
      .select("name")
      .eq("id", r.resident_id)
      .maybeSingle();

    await postToSlack(
      buildCancellationFeeMessage({
        residentName: resident?.name ?? "（不明）",
        kind: r.kind,
        startDate: r.start_date,
        startMeal: r.start_meal,
        endDate: r.end_date,
        endMeal: r.end_meal,
        createdAt: r.created_at,
        meals: r.cancellation_fee_meals ?? null,
        yen: r.cancellation_fee_yen ?? null,
        note: r.cancellation_fee_note ?? null,
        baseUrl: resolveBaseUrl(process.env),
      }),
      webhookUrl,
    );
  } catch (e) {
    console.error("Slack へのキャンセル料通知の準備に失敗しました", e instanceof Error ? e.name : "unknown");
  }
}
