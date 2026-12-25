import "server-only";
import type { DeadlineSettings } from "@/lib/dates/deadline";
import { createClient } from "@/lib/supabase/server";
import { toServeTimes, type ServeTimes } from "@/lib/meals/serve-times";
import { toDeadlineSettings } from "./deadline-settings";

/**
 * この施設の、締切の設定（何日前・何時）を読み込む（deadline_rules。段ごとに 1 行）。
 * 行がなければ、既定値（5 日前・2 日前・15 時）。DB の private.deadline_status も、同じ扱い。
 */
export async function loadDeadlineSettings(): Promise<DeadlineSettings> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("deadline_rules").select("stage, days_before, hour");
  if (error) throw new Error(`締切の設定を読み込めませんでした: ${error.message}`);
  return toDeadlineSettings(data ?? []);
}

/**
 * この施設の、食事の提供時刻（朝・昼・夕）を読み込む（meal_serve_times。食事ごとに 1 行）。
 * 行がなければ、既定値（07:30・12:00・18:00）。DB の private.resolve_stay_slot も、同じ扱い。
 */
export async function loadServeTimes(): Promise<ServeTimes> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("meal_serve_times").select("meal, serve_time");
  if (error) throw new Error(`食事の提供時刻を読み込めませんでした: ${error.message}`);
  return toServeTimes(data ?? []);
}
