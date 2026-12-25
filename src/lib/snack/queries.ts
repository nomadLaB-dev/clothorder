import "server-only";
import { createClient } from "@/lib/supabase/server";
import { sortExceptionsNewestFirst, sortSettingsNewestFirst, type SnackExceptionLike, type SnackSettingLike } from "./resolve";

export interface ResidentSnack {
  /** 基本のおやつ。新しい版が先頭 */
  settings: SnackSettingLike[];
  /** 期間限定。開始日の新しい順 */
  exceptions: SnackExceptionLike[];
}

/** 利用者ごとの、おやつの設定（基本の版と期間限定）。ids を渡すと、その人たちだけ */
export async function loadSnackByResident(ids?: readonly string[]): Promise<Map<string, ResidentSnack>> {
  const supabase = await createClient();
  let settingsQuery = supabase.from("snack_settings").select("id, resident_id, valid_from, weekday_mask, created_at");
  let exceptionsQuery = supabase
    .from("snack_exceptions")
    .select("id, resident_id, start_date, end_date, weekday_mask, created_at");
  if (ids) {
    settingsQuery = settingsQuery.in("resident_id", [...ids]);
    exceptionsQuery = exceptionsQuery.in("resident_id", [...ids]);
  }
  const [settings, exceptions] = await Promise.all([settingsQuery, exceptionsQuery]);
  if (settings.error) throw new Error(`おやつの設定を読み込めませんでした: ${settings.error.message}`);
  if (exceptions.error) throw new Error(`おやつの期間限定の変更を読み込めませんでした: ${exceptions.error.message}`);

  const out = new Map<string, ResidentSnack>();
  const get = (id: string) => {
    let v = out.get(id);
    if (!v) out.set(id, (v = { settings: [], exceptions: [] }));
    return v;
  };
  for (const s of settings.data ?? []) get(s.resident_id).settings.push(s);
  for (const e of exceptions.data ?? []) get(e.resident_id).exceptions.push(e);
  for (const v of out.values()) {
    v.settings = sortSettingsNewestFirst(v.settings);
    v.exceptions = sortExceptionsNewestFirst(v.exceptions);
  }
  return out;
}
