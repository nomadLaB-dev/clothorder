import { addDays } from "@/lib/dates/jst";
import { MEAL_LABELS, type MealSlot } from "@/lib/diet/labels";

/** 食事の提供時刻（日本時間の HH:MM）。朝 < 昼 < 夕 */
export interface ServeTimes {
  asa: string;
  hiru: string;
  yoru: string;
}

/** 既定の提供時刻。DB の meal_serve_times の初期値と、同じ */
export const DEFAULT_SERVE_TIMES: ServeTimes = { asa: "07:30", hiru: "12:00", yoru: "18:00" };

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * 時刻（HH:MM）を検証して、HH:MM にそろえる。DB の time 型の値（HH:MM:SS）も受け付ける。
 * 正しくなければ null。
 */
export function parseTimeOfDay(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  const short = /^\d{2}:\d{2}:00(\.0+)?$/.test(v) ? v.slice(0, 5) : v;
  return TIME_RE.test(short) ? short : null;
}

/** 提供時刻の順序（朝 < 昼 < 夕）の検証。正しければ null、誤りならエラーの文。DB の check と同じ */
export function validateServeTimes(t: ServeTimes): string | null {
  if (!(t.asa < t.hiru && t.hiru < t.yoru)) {
    return "提供時刻は、朝 → 昼 → 夕の順に、遅くなるように入力してください。";
  }
  return null;
}

/**
 * DB の行（meal_serve_times。食事ごとに 1 行）から。time 型の値（HH:MM:SS）を、HH:MM にそろえる。
 * 食事の行がなければ、その食事は既定値。DB の private.serve_time_of も、同じ扱い。
 */
export function toServeTimes(rows: { meal: string; serve_time: string }[]): ServeTimes {
  const of = (meal: MealSlot) => parseTimeOfDay(rows.find((r) => r.meal === meal)?.serve_time) ?? DEFAULT_SERVE_TIMES[meal];
  return { asa: of("asa"), hiru: of("hiru"), yoru: of("yoru") };
}

export interface ResolvedSlot {
  date: string;
  meal: MealSlot;
}

/**
 * 日付と時刻から、入所の最初の食事・退所の最後の食事を決める。DB の private.resolve_stay_slot と、同じ規則。
 *   start（入所）: その時刻以降に、最初に提供される食事。夕食のあとなら、翌日の朝
 *   end（退所）  : その時刻以前に、最後に提供された食事。朝食の前なら、前日の夕
 * ちょうどの時刻は、その食事を含む。
 */
export function resolveStaySlot(serve: ServeTimes, date: string, time: string, edge: "start" | "end"): ResolvedSlot {
  if (edge === "start") {
    if (time <= serve.asa) return { date, meal: "asa" };
    if (time <= serve.hiru) return { date, meal: "hiru" };
    if (time <= serve.yoru) return { date, meal: "yoru" };
    return { date: addDays(date, 1), meal: "asa" };
  }
  if (time >= serve.yoru) return { date, meal: "yoru" };
  if (time >= serve.hiru) return { date, meal: "hiru" };
  if (time >= serve.asa) return { date, meal: "asa" };
  return { date: addDays(date, -1), meal: "yoru" };
}

/** 画面の案内用: 「3/5 夕食から」「3/5 朝食まで」のような、決まった食事の説明 */
export function describeResolvedSlot(slot: ResolvedSlot, edge: "start" | "end"): string {
  return `${slot.date}（${MEAL_LABELS[slot.meal]}${edge === "start" ? "から" : "まで"}）`;
}
