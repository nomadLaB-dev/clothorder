"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { mapDbErrorToCode, type ErrorCode, type SavedCode } from "@/lib/flash-messages";
import { parseStaffForm } from "@/lib/staff/form";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function backSaved(code: SavedCode): never {
  redirect(`/staff?saved=${code}`);
}

function backError(code: ErrorCode): never {
  redirect(`/staff?error=${code}`);
}

async function requireManager() {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageStaff")) backError("forbidden");
}

/** 職員の追加（id なし）または変更（id あり）。変更できるのは、名前と並び順 */
export async function saveStaffAction(formData: FormData) {
  await requireManager();

  const rawId = formData.get("id");
  const id = typeof rawId === "string" ? rawId.trim() : "";
  if (id && !UUID_RE.test(id)) backError("invalid_input");

  const parsed = parseStaffForm(formData);
  if (!parsed.ok) backError("invalid_input");

  const supabase = await createClient();
  if (id) {
    const { data, error } = await supabase.from("staff").update(parsed.value).eq("id", id).select("id");
    if (error) backError(mapDbErrorToCode(error));
    if (!data || data.length === 0) backError("not_found");
  } else {
    const { error } = await supabase.from("staff").insert(parsed.value);
    if (error) backError(mapDbErrorToCode(error));
  }

  revalidatePath("/staff");
  backSaved(id ? "updated" : "created");
}

/** 有効・無効の切り替え（削除はできない。退職などは、無効にする） */
export async function toggleStaffActiveAction(formData: FormData) {
  await requireManager();

  const rawId = formData.get("id");
  const id = typeof rawId === "string" ? rawId.trim() : "";
  if (!UUID_RE.test(id)) backError("invalid_input");
  const active = formData.get("active") === "true";

  const supabase = await createClient();
  const { data, error } = await supabase.from("staff").update({ is_active: active }).eq("id", id).select("id");
  if (error) backError(mapDbErrorToCode(error));
  if (!data || data.length === 0) backError("not_found");

  revalidatePath("/staff");
  backSaved(active ? "reactivated" : "deactivated");
}
