"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Json } from "@/lib/database.types";
import type { DbErrorLike } from "@/lib/db-errors";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { mapDbErrorToCode, type ErrorCode, type SavedCode } from "@/lib/flash-messages";
import { findMaster, parseGrams, parseMasterForm, parseWaterMl } from "@/lib/masters/config";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MASTER_NAME_LENGTH = 100;
const MAX_CARD_LABEL_LENGTH = 50;
const MAX_STAPLE_PORTION_ENTRIES = 200;

function text(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function backSaved(code: SavedCode): never {
  redirect(`/masters?saved=${code}`);
}

function backError(code: ErrorCode): never {
  redirect(`/masters?error=${code}`);
}

/** マスタの表を、テーブル名の文字列から扱うための、最小限の型 */
interface GenericTable {
  insert(values: Record<string, unknown>): PromiseLike<{ error: DbErrorLike | null }>;
  update(values: Record<string, unknown>): {
    eq(column: string, value: string): {
      select(columns: string): PromiseLike<{ data: unknown[] | null; error: DbErrorLike | null }>;
    };
  };
}

/** マスタ 1 行の、追加または変更 */
export async function saveMasterAction(formData: FormData) {
  const auth = await requireAuth();
  const def = findMaster(formData.get("table"));
  if (!def) backError("invalid_input");
  if (!hasPermission(auth.profile.role, def.permission)) backError("forbidden");

  const id = text(formData, "id");
  if (id && !UUID_RE.test(id)) backError("invalid_input");

  const mode = id ? "update" : "create";
  const parsed = parseMasterForm(def, formData, mode);
  if (!parsed.ok) backError("invalid_input");

  for (const field of def.fields) {
    if (field.type !== "text") continue;
    const v = parsed.value[field.name];
    if (typeof v !== "string") continue;
    const limit = field.name === "card_label" ? MAX_CARD_LABEL_LENGTH : MAX_MASTER_NAME_LENGTH;
    if (v.length > limit) backError("invalid_input");
  }

  const supabase = await createClient();
  const table = supabase.from(def.table) as unknown as GenericTable;

  if (mode === "create") {
    const { error } = await table.insert(parsed.value);
    if (error) backError(mapDbErrorToCode(error));
  } else {
    const { data, error } = await table.update(parsed.value).eq("id", id).select("id");
    if (error) backError(mapDbErrorToCode(error));
    if (!data || data.length === 0) backError("not_found");
  }

  revalidatePath("/masters");
  backSaved(mode === "create" ? "created" : "updated");
}

/** マスタ 1 行の、有効・無効の切り替え（削除はできない） */
export async function toggleMasterActiveAction(formData: FormData) {
  const auth = await requireAuth();
  const def = findMaster(formData.get("table"));
  if (!def) backError("invalid_input");
  if (!hasPermission(auth.profile.role, def.permission)) backError("forbidden");

  const id = text(formData, "id");
  if (!UUID_RE.test(id)) backError("invalid_input");
  const active = text(formData, "active") === "true";

  const supabase = await createClient();
  const table = supabase.from(def.table) as unknown as GenericTable;
  const { data, error } = await table.update({ is_active: active }).eq("id", id).select("id");
  if (error) backError(mapDbErrorToCode(error));
  if (!data || data.length === 0) backError("not_found");

  revalidatePath("/masters");
  backSaved(active ? "reactivated" : "deactivated");
}

/** 提供量（炊き方 × 量 → 炊飯前の米の g と、炊く水の ml）の一括保存 */
export async function saveStaplePortionsAction(formData: FormData) {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageCookingMasters")) backError("forbidden");

  // 米の欄（grams_<炊き方>_<量>）を 1 組 = 1 件として読み、同じ組の水の欄（water_<炊き方>_<量>）を添える
  const entries: Array<{ staple_id: string; amount_id: string; grams: number | null; water_ml: number | null }> = [];
  for (const [key, value] of formData.entries()) {
    const m = /^grams_([0-9a-f-]{36})_([0-9a-f-]{36})$/i.exec(key);
    if (!m || !UUID_RE.test(m[1]) || !UUID_RE.test(m[2])) continue;
    if (entries.length >= MAX_STAPLE_PORTION_ENTRIES) backError("too_many_items");
    const grams = parseGrams(value);
    if (grams === "invalid") backError("invalid_input");
    const waterMl = parseWaterMl(formData.get(`water_${m[1]}_${m[2]}`));
    if (waterMl === "invalid") backError("invalid_input");
    entries.push({ staple_id: m[1], amount_id: m[2], grams, water_ml: waterMl });
  }
  if (entries.length === 0) backError("invalid_input");

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_staple_portions", {
    p_entries: entries as unknown as Json,
  });
  if (error) backError(mapDbErrorToCode(error));

  revalidatePath("/masters");
  backSaved("portions_saved");
}
