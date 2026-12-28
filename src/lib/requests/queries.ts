import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Row } from "@/lib/db-types";
import { loadResidentViews } from "@/lib/diet/queries";
import { pickRequestBefore } from "./before";
import {
  billingDateOfRequest,
  isValidYearMonth,
  matchesBillingMonth,
  type CancellationFeeStatus,
} from "./cancellation-fee";
import type { RequestBefore } from "./describe";
import { resolveRequesterName } from "./requester";

export interface RequestView {
  request: Row<"requests">;
  residentName: string;
  createdByName: string | null;
  /** 依頼元の職員を指定した、過去の依頼だけに入る（紐付いたアカウント名。なければ職員名） */
  requestedByName: string | null;
  reviewedByName: string | null;
  cancellationFeeUpdatedByName: string | null;
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function attachRequestNames(supabase: Supabase, requests: Row<"requests">[]): Promise<RequestView[]> {
  if (requests.length === 0) return [];

  const residentIds = [...new Set(requests.map((r) => r.resident_id))];
  const [residents, profiles, staff] = await Promise.all([
    supabase.from("residents").select("id, name").in("id", residentIds),
    supabase.from("profiles").select("id, display_name"),
    supabase.from("staff").select("id, name, profile_id"),
  ]);
  if (residents.error) throw new Error(`利用者を読み込めませんでした: ${residents.error.message}`);
  if (profiles.error) throw new Error(`職員を読み込めませんでした: ${profiles.error.message}`);
  if (staff.error) throw new Error(`職員マスタを読み込めませんでした: ${staff.error.message}`);

  const residentName = new Map((residents.data ?? []).map((r) => [r.id, r.name]));
  const accountName = new Map((profiles.data ?? []).map((p) => [p.id, p.display_name]));
  const staffById = new Map((staff.data ?? []).map((s) => [s.id, s]));

  return requests.map((request) => ({
    request,
    residentName: residentName.get(request.resident_id) ?? "（不明）",
    createdByName: request.created_by ? (accountName.get(request.created_by) ?? null) : null,
    requestedByName: resolveRequesterName(request.requested_by_staff_id, staffById, accountName),
    reviewedByName: request.reviewed_by ? (accountName.get(request.reviewed_by) ?? null) : null,
    cancellationFeeUpdatedByName: request.cancellation_fee_updated_by
      ? (accountName.get(request.cancellation_fee_updated_by) ?? null)
      : null,
  }));
}

/** 依頼の一覧（新しい順）。status を指定すると、その状態だけ。residentId を指定すると、その利用者だけ。 */
export async function loadRequests(options: { status?: Row<"requests">["status"]; residentId?: string; limit?: number } = {}): Promise<RequestView[]> {
  const supabase = await createClient();

  let query = supabase.from("requests").select("*").order("created_at", { ascending: false }).limit(options.limit ?? 200);
  if (options.status) query = query.eq("status", options.status);
  if (options.residentId) query = query.eq("resident_id", options.residentId);

  const { data: requests, error } = await query;
  if (error) throw new Error(`依頼を読み込めませんでした: ${error.message}`);
  if (!requests || requests.length === 0) return [];

  return attachRequestNames(supabase, requests);
}

const CANCELLATION_FEE_BATCH_SIZE = 1000;

/**
 * 指定月のキャンセル料が記録された依頼の一覧（上限 200 件の制限なし）。
 * 請求基準日（billingDateOfRequest）の降順、同日は created_at 降順で返す。
 */
export async function loadCancellationFeeRequests(opts: {
  month: string;
  status?: "all" | CancellationFeeStatus;
}): Promise<RequestView[]> {
  if (!isValidYearMonth(opts.month)) return [];

  const supabase = await createClient();
  const status = opts.status ?? "all";
  const matched: Row<"requests">[] = [];

  for (let offset = 0; ; offset += CANCELLATION_FEE_BATCH_SIZE) {
    let query = supabase
      .from("requests")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + CANCELLATION_FEE_BATCH_SIZE - 1);

    if (status === "all") {
      query = query.not("cancellation_fee_status", "is", null);
    } else {
      query = query.eq("cancellation_fee_status", status);
    }

    const { data, error } = await query;
    if (error) throw new Error(`キャンセル料の依頼を読み込めませんでした: ${error.message}`);
    const batch = data ?? [];
    for (const r of batch) {
      if (matchesBillingMonth(r, opts.month)) {
        matched.push(r);
      }
    }
    if (batch.length < CANCELLATION_FEE_BATCH_SIZE) break;
  }

  matched.sort((a, b) => {
    const dateDiff = billingDateOfRequest(b).localeCompare(billingDateOfRequest(a));
    if (dateDiff !== 0) return dateDiff;
    return b.created_at.localeCompare(a.created_at);
  });

  return attachRequestNames(supabase, matched);
}

/** キャンセル料が「確認中」のまま未確定の依頼件数 */
export async function countCheckingCancellationFees(): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("requests")
    .select("id", { count: "exact", head: true })
    .eq("cancellation_fee_status", "checking");
  if (error) return 0;
  return count ?? 0;
}

/** 依頼ごとの「変更前」（依頼の id → 変更前）。復元できない依頼は、含まれない */
export async function loadRequestBefores(views: readonly Pick<RequestView, "request">[]): Promise<Map<string, RequestBefore>> {
  const targets = views.filter(
    ({ request: r }) => r.kind === "diet_change" || r.kind === "temporary_change" || r.kind === "allergy_change",
  );
  const result = new Map<string, RequestBefore>();
  if (targets.length === 0) return result;

  const ids = [...new Set(targets.map(({ request }) => request.resident_id))];
  const residents = new Map((await loadResidentViews({ ids })).map((v) => [v.resident.id, v]));

  for (const { request: r } of targets) {
    const v = residents.get(r.resident_id);
    const before = pickRequestBefore(r, v ? { versions: v.versions, allergy: v.allergy } : undefined);
    if (before) result.set(r.id, before);
  }
  return result;
}

/** 承認待ちの依頼の数（ナビゲーションの表示用） */
export async function loadPendingCount(): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  if (error) return 0;
  return count ?? 0;
}

export interface OpenCancellation {
  id: string;
  residentId: string;
  residentName: string;
  startDate: string;
  startMeal: Row<"meal_exceptions">["start_meal"];
}

/** 終了未定の欠食（「再開」の依頼で、終わらせる対象） */
export async function loadOpenCancellations(): Promise<OpenCancellation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meal_exceptions")
    .select("id, resident_id, start_date, start_meal")
    .eq("kind", "cancellation")
    .is("end_date", null)
    .order("start_date");
  if (error) throw new Error(`欠食を読み込めませんでした: ${error.message}`);
  if (!data || data.length === 0) return [];

  const { data: residents, error: rErr } = await supabase
    .from("residents")
    .select("id, name")
    .in("id", [...new Set(data.map((e) => e.resident_id))]);
  if (rErr) throw new Error(`利用者を読み込めませんでした: ${rErr.message}`);
  const names = new Map((residents ?? []).map((r) => [r.id, r.name]));

  return data.map((e) => ({
    id: e.id,
    residentId: e.resident_id,
    residentName: names.get(e.resident_id) ?? "（不明）",
    startDate: e.start_date,
    startMeal: e.start_meal,
  }));
}
