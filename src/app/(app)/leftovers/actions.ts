"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Json } from "@/lib/database.types";
import { friendlyDbError } from "@/lib/db-errors";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { mapDbErrorToCode, type ErrorCode, type SavedCode } from "@/lib/flash-messages";
import { parseLeftoverForm, parseUseForm, type LeftoverArgs } from "@/lib/leftovers/form";
import { createClient } from "@/lib/supabase/server";

export interface LeftoverFormState {
  error: string | null;
  message?: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NAME_LENGTH = 100;
const MAX_NOTE_LENGTH = 1000;
const MAX_USE_QUANTITY = 9999;

function text(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function backSaved(code: SavedCode): never {
  redirect(`/leftovers?saved=${code}`);
}

function backError(code: ErrorCode): never {
  redirect(`/leftovers?error=${code}`);
}

async function requireManager(): Promise<boolean> {
  const auth = await requireAuth();
  return hasPermission(auth.profile.role, "manageLeftovers");
}

function validateLeftoverArgs(args: LeftoverArgs): string | null {
  if (args.name.length > MAX_NAME_LENGTH) {
    return `商品名が長すぎます（${MAX_NAME_LENGTH} 文字まで）。`;
  }
  if (args.note && args.note.length > MAX_NOTE_LENGTH) {
    return `備考が長すぎます（${MAX_NOTE_LENGTH} 文字まで）。`;
  }
  if (!args.allergy.allergen_ids.every((aid) => UUID_RE.test(aid))) {
    return "アレルゲンの選択が正しくありません。画面を開き直してください。";
  }
  return null;
}

/** 余りの登録（厨房・システム管理者） */
export async function registerLeftoverAction(_prev: LeftoverFormState, formData: FormData): Promise<LeftoverFormState> {
  if (!(await requireManager())) return { error: "余りを登録する権限がありません。" };

  const parsed = parseLeftoverForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const a = parsed.value;
  const validationError = validateLeftoverArgs(a);
  if (validationError) return { error: validationError };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("register_leftover", {
    p_name: a.name,
    p_quantity: a.quantity,
    p_expires_on: a.expires_on,
    p_allergy: a.allergy as unknown as Json,
    p_reason: a.reason,
    p_note: a.note ?? undefined,
  });
  if (error) return { error: friendlyDbError(error) };

  revalidatePath("/leftovers");
  redirect(`/leftovers/${data}`);
}

/** 余りの変更（厨房・システム管理者） */
export async function updateLeftoverAction(_prev: LeftoverFormState, formData: FormData): Promise<LeftoverFormState> {
  if (!(await requireManager())) return { error: "余りを変更する権限がありません。" };

  const id = text(formData, "id");
  if (!UUID_RE.test(id)) return { error: "対象の余りが正しくありません。" };
  const parsed = parseLeftoverForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const a = parsed.value;
  const validationError = validateLeftoverArgs(a);
  if (validationError) return { error: validationError };

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_leftover", {
    p_id: id,
    p_name: a.name,
    p_quantity: a.quantity,
    p_expires_on: a.expires_on,
    p_allergy: a.allergy as unknown as Json,
    p_reason: a.reason,
    p_note: a.note ?? undefined,
  });
  if (error) return { error: friendlyDbError(error) };

  revalidatePath("/leftovers");
  revalidatePath(`/leftovers/${id}`);
  return { error: null, message: "保存しました。" };
}

/** 余りを使う（誰に・何食。食べられない人には、DB が、使わせない） */
export async function recordLeftoverUseAction(_prev: LeftoverFormState, formData: FormData): Promise<LeftoverFormState> {
  if (!(await requireManager())) return { error: "余りを使う権限がありません。" };

  const parsed = parseUseForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const a = parsed.value;
  if (a.quantity > MAX_USE_QUANTITY) {
    return { error: `使う数量（食数）は ${MAX_USE_QUANTITY} 以下で入力してください。` };
  }
  if (a.note && a.note.length > MAX_NOTE_LENGTH) {
    return { error: `メモが長すぎます（${MAX_NOTE_LENGTH} 文字まで）。` };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("use_leftover", {
    p_id: a.leftover_id,
    p_resident_id: a.resident_id,
    p_quantity: a.quantity,
    p_note: a.note ?? undefined,
  });
  if (error) return { error: friendlyDbError(error) };

  revalidatePath("/leftovers");
  revalidatePath(`/leftovers/${a.leftover_id}`);
  return { error: null, message: "使った記録を、残しました。" };
}

/** 廃棄（厨房・システム管理者） */
export async function discardLeftoverAction(formData: FormData) {
  if (!(await requireManager())) backError("forbidden");

  const id = text(formData, "id");
  if (!UUID_RE.test(id)) backError("invalid_input");

  const note = text(formData, "note");
  if (note.length > MAX_NOTE_LENGTH) backError("invalid_input");

  const supabase = await createClient();
  const { error } = await supabase.rpc("discard_leftover", { p_id: id, p_note: note || undefined });
  if (error) backError(mapDbErrorToCode(error));

  revalidatePath("/leftovers");
  backSaved("discarded");
}
