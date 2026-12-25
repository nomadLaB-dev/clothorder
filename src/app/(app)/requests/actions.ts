"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { Json } from "@/lib/database.types";
import { friendlyDbError } from "@/lib/db-errors";
import { hasPermission } from "@/lib/auth/permissions";
import { requireAuth } from "@/lib/auth/profile";
import { safeNextPath } from "@/lib/auth/redirect";
import type { AllergyJson, DietProfileJson } from "@/lib/diet/form";
import { termsFor } from "@/lib/terms/terms";
import { mapDbErrorToCode, type ErrorCode, type SavedCode } from "@/lib/flash-messages";
import { parseCancellationFeeInput } from "@/lib/requests/cancellation-fee";
import { parseRequestForm, type RequestArgs } from "@/lib/requests/form";
import { isPastTargetDate, PAST_TARGET_MESSAGE } from "@/lib/dates/deadline";
import { rejectsPastTarget, requestTargetDate, requiresApproval } from "@/lib/requests/kinds";
import { checksStay, describeStayViolation, type StayPeriod } from "@/lib/requests/stay";
import { notifySlackForCancellationFee, notifySlackForRequest } from "@/lib/slack/notify";
import { createClient } from "@/lib/supabase/server";

export interface RequestFormState {
  error: string | null;
  message?: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MEMO_LENGTH = 1000;
const MAX_NOTE_LENGTH = 500;

function text(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function backSaved(code: SavedCode): never {
  redirect(`/requests?saved=${code}`);
}

function backError(code: ErrorCode): never {
  redirect(`/requests?error=${code}`);
}

const ALLOWED_RETURN_PATHS = new Set(["/requests", "/requests/cancellation-fees"]);

/** キャンセル料更新後の戻り先を /requests 系パスに限定して検証する（オープンリダイレクト防止） */
function safeRequestsReturnTo(raw: string): string {
  const candidate = safeNextPath(raw, "/requests");
  try {
    const url = new URL(candidate, "http://localhost");
    if (!ALLOWED_RETURN_PATHS.has(url.pathname)) return "/requests";
    url.searchParams.delete("saved");
    url.searchParams.delete("error");
    const qs = url.searchParams.toString();
    return qs ? `${url.pathname}?${qs}` : url.pathname;
  } catch {
    return "/requests";
  }
}

function redirectToWithFlash(returnTo: string, key: "saved", code: SavedCode): never;
function redirectToWithFlash(returnTo: string, key: "error", code: ErrorCode): never;
function redirectToWithFlash(returnTo: string, key: "saved" | "error", code: SavedCode | ErrorCode): never {
  const url = new URL(safeRequestsReturnTo(returnTo), "http://localhost");
  url.searchParams.set(key, code);
  const qs = url.searchParams.toString();
  redirect(`${url.pathname}?${qs}`);
}

function isOptionalUuid(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && UUID_RE.test(value));
}

function validateDietProfilePayload(profile: DietProfileJson): string | null {
  if (
    !UUID_RE.test(profile.staple_cooking_type_id) ||
    !isOptionalUuid(profile.staple_portion_size_id) ||
    !UUID_RE.test(profile.side_form_id) ||
    !UUID_RE.test(profile.soup_form_id) ||
    !profile.utensil_ids.every((id) => UUID_RE.test(id)) ||
    !profile.restriction_ids.every((id) => UUID_RE.test(id))
  ) {
    return "基本食箋の選択肢が正しくありません。画面を開き直してください。";
  }
  if (profile.card_note && profile.card_note.length > MAX_NOTE_LENGTH) {
    return `食札の特記が長すぎます（${MAX_NOTE_LENGTH} 文字まで）。`;
  }
  for (const override of Object.values(profile.meals)) {
    if (!override) continue;
    if (
      !isOptionalUuid(override.staple_cooking_type_id) ||
      !isOptionalUuid(override.staple_portion_size_id) ||
      !isOptionalUuid(override.side_form_id) ||
      !isOptionalUuid(override.soup_form_id)
    ) {
      return "食事ごとの上書き指定が正しくありません。画面を開き直してください。";
    }
  }
  return null;
}

function validateAllergyPayload(allergy: AllergyJson): string | null {
  if (!allergy.allergen_ids.every((id) => UUID_RE.test(id))) {
    return "アレルゲンの選択が正しくありません。画面を開き直してください。";
  }
  if (allergy.note && allergy.note.length > MAX_NOTE_LENGTH) {
    return `アレルギーの補足メモが長すぎます（${MAX_NOTE_LENGTH} 文字まで）。`;
  }
  return null;
}

function validateRequestArgs(args: RequestArgs): string | null {
  if (args.memo && args.memo.length > MAX_MEMO_LENGTH) {
    return `厨房への伝言が長すぎます（${MAX_MEMO_LENGTH} 文字まで）。`;
  }
  if (args.payload.profile) {
    const err = validateDietProfilePayload(args.payload.profile as DietProfileJson);
    if (err) return err;
  }
  if (args.payload.allergy) {
    const err = validateAllergyPayload(args.payload.allergy as AllergyJson);
    if (err) return err;
  }
  return null;
}

const sentMessage = (request: string) => `厨房に、${request}を送りました。厨房が承認すると、反映されます。`;
const APPLIED_MESSAGE = "反映しました。厨房に通知しました。";

/**
 * 依頼を送る（介護施設・システム管理者）。
 * 利用者の画面で、基本食箋・アレルギーを変更して保存したときも、この関数が、依頼を作る（直接は、変更されない）。
 */
export async function submitRequestAction(_prev: RequestFormState, formData: FormData): Promise<RequestFormState> {
  const auth = await requireAuth();
  const terms = termsFor(auth.profile.role);
  if (!hasPermission(auth.profile.role, "submitRequest")) {
    return { error: `${terms.request}を送る権限がありません。` };
  }

  const parsed = parseRequestForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const a = parsed.value;

  const validationError = validateRequestArgs(a);
  if (validationError) return { error: validationError };

  if (rejectsPastTarget(a.kind)) {
    const target = requestTargetDate(a.kind, a.start_date, a.end_date);
    if (target && isPastTargetDate(target)) return { error: PAST_TARGET_MESSAGE };
  }

  const supabase = await createClient();

  // 入所期間の外（退所後・入所前）の食事の変更は、受け付けない。DB（apply_request）も、同じ規則で断る
  if (checksStay(a.kind)) {
    // 欠食の終了（再開）は、終わらせる欠食の開始を、ここでは知らない。最後の食事だけを見て、あとは DB に任せる
    const from = a.kind === "resume" ? a.end_date && a.end_meal && { date: a.end_date, meal: a.end_meal } : a.start_date && a.start_meal && { date: a.start_date, meal: a.start_meal };
    const to = a.kind !== "resume" && a.end_date && a.end_meal ? { date: a.end_date, meal: a.end_meal } : null;
    if (from) {
      const { data: periods, error: periodsError } = await supabase
        .from("residency_periods")
        .select("start_date, start_meal, end_date, end_meal")
        .eq("resident_id", a.resident_id);
      if (periodsError) return { error: friendlyDbError(periodsError) };
      const violation = describeStayViolation((periods ?? []) as StayPeriod[], from, to);
      if (violation) return { error: violation };
    }
  }

  const { data: requestId, error } = await supabase.rpc("submit_request", {
    p_kind: a.kind,
    p_resident_id: a.resident_id,
    p_requested_by: a.requested_by,
    p_start_date: a.start_date ?? undefined,
    p_start_meal: a.start_meal ?? undefined,
    p_end_date: a.end_date ?? undefined,
    p_end_meal: a.end_meal ?? undefined,
    p_payload: a.payload as unknown as Json,
    p_memo: a.memo ?? undefined,
  });
  if (error) return { error: friendlyDbError(error) };
  // Slack への通知は、応答のあとで送る（失敗しても、依頼は送れている）
  after(() => notifySlackForRequest(requestId));

  revalidatePath("/requests");
  revalidatePath(`/residents/${a.resident_id}`);

  const redirectTo = text(formData, "redirect");
  if (redirectTo) redirect(safeNextPath(redirectTo, "/requests"));
  return { error: null, message: requiresApproval(a.kind) ? sentMessage(terms.request) : APPLIED_MESSAGE };
}

/** 承認（厨房・システム管理者）。必要に応じてキャンセル料も同時に記録する。 */
export async function approveRequestAction(formData: FormData) {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "reviewRequest")) backError("forbidden");

  const id = text(formData, "id");
  if (!UUID_RE.test(id)) backError("invalid_input");

  const rawFeeStatus = text(formData, "cancellation_fee_status") || "none";
  const parsedFee = parseCancellationFeeInput({
    status: rawFeeStatus,
    meals: text(formData, "cancellation_fee_meals"),
    yen: text(formData, "cancellation_fee_yen"),
    note: text(formData, "cancellation_fee_note"),
  });
  if (!parsedFee.ok) backError(parsedFee.errorCode);
  const fee = parsedFee.value;

  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_request", {
    p_request_id: id,
    p_cancellation_fee_status: fee.status ?? undefined,
    p_cancellation_fee_meals: fee.meals ?? undefined,
    p_cancellation_fee_yen: fee.yen ?? undefined,
    p_cancellation_fee_note: fee.note ?? undefined,
  });
  if (error) backError(mapDbErrorToCode(error));

  if (fee.status === "incurred") {
    after(() => notifySlackForCancellationFee(id));
  }

  revalidatePath("/requests");
  revalidatePath("/requests/cancellation-fees");
  revalidatePath("/");
  revalidatePath("/kitchen");
  revalidatePath("/residents");
  revalidatePath("/cards");
  revalidatePath("/", "layout");
  backSaved(fee.status === "incurred" ? "approved_with_fee" : "approved");
}

/** 承認済み依頼のキャンセル料を記録・更新する（厨房・システム管理者）。 */
export async function updateCancellationFeeAction(formData: FormData) {
  const returnTo = safeRequestsReturnTo(text(formData, "return_to"));
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageCancellationFees")) {
    redirectToWithFlash(returnTo, "error", "forbidden");
  }

  const requestId = text(formData, "request_id");
  if (!UUID_RE.test(requestId)) {
    redirectToWithFlash(returnTo, "error", "invalid_input");
  }

  const parsedFee = parseCancellationFeeInput({
    status: text(formData, "cancellation_fee_status"),
    meals: text(formData, "cancellation_fee_meals"),
    yen: text(formData, "cancellation_fee_yen"),
    note: text(formData, "cancellation_fee_note"),
  });
  if (!parsedFee.ok) {
    redirectToWithFlash(returnTo, "error", parsedFee.errorCode);
  }
  const fee = parsedFee.value;
  if (!fee.status) {
    redirectToWithFlash(returnTo, "error", "invalid_fee_status");
  }

  const supabase = await createClient();
  const { data: prev } = await supabase
    .from("requests")
    .select("cancellation_fee_status, cancellation_fee_meals, cancellation_fee_yen, cancellation_fee_note")
    .eq("id", requestId)
    .maybeSingle();

  const { error } = await supabase.rpc("update_request_cancellation_fee", {
    p_request_id: requestId,
    p_cancellation_fee_status: fee.status,
    p_cancellation_fee_meals: fee.meals ?? undefined,
    p_cancellation_fee_yen: fee.yen ?? undefined,
    p_cancellation_fee_note: fee.note ?? undefined,
  });
  if (error) {
    redirectToWithFlash(returnTo, "error", mapDbErrorToCode(error));
  }

  const shouldNotify =
    fee.status === "incurred" &&
    (prev?.cancellation_fee_status !== "incurred" ||
      prev?.cancellation_fee_meals !== fee.meals ||
      prev?.cancellation_fee_yen !== fee.yen ||
      prev?.cancellation_fee_note !== fee.note);
  if (shouldNotify) {
    after(() => notifySlackForCancellationFee(requestId));
  }

  revalidatePath("/requests");
  revalidatePath("/requests/cancellation-fees");
  redirectToWithFlash(returnTo, "saved", "cancellation_fee_saved");
}

/** 取り下げ（介護施設・システム管理者）。承認される前の依頼だけ。 */
export async function withdrawRequestAction(formData: FormData) {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "submitRequest")) backError("forbidden");

  const id = text(formData, "id");
  if (!UUID_RE.test(id)) backError("invalid_input");

  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_request", { p_request_id: id });
  if (error) backError(mapDbErrorToCode(error));

  revalidatePath("/", "layout");
  backSaved("withdrawn");
}
