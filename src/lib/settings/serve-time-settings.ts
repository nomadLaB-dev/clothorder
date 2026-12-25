import { parseTimeOfDay, validateServeTimes } from "@/lib/meals/serve-times";

export type ServeTimeSettingsParse =
  | {
      ok: true;
      // DB の関数 update_serve_times の引数の名前で返す（そのまま rpc に渡せる）
      value: { p_asa: string; p_hiru: string; p_yoru: string };
    }
  | { ok: false; error: string };

/**
 * 食事の提供時刻（朝・昼・夕）の入力を検証する。
 *   ・時刻は HH:MM。朝 < 昼 < 夕 の順で、遅くなること
 * DB の順序の検査（meal_serve_times_order_check）も、同じ規則で拒否する。
 */
export function parseServeTimeSettingsForm(fd: FormData): ServeTimeSettingsParse {
  const asa = parseTimeOfDay(fd.get("serve_time_asa"));
  const hiru = parseTimeOfDay(fd.get("serve_time_hiru"));
  const yoru = parseTimeOfDay(fd.get("serve_time_yoru"));
  if (!asa || !hiru || !yoru) {
    return { ok: false, error: "提供時刻は、朝・昼・夕のすべてを、時:分で入力してください。" };
  }
  const orderError = validateServeTimes({ asa, hiru, yoru });
  if (orderError) return { ok: false, error: orderError };
  return { ok: true, value: { p_asa: asa, p_hiru: hiru, p_yoru: yoru } };
}
