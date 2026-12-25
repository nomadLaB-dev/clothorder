import { compareRooms } from "@/lib/diet/rooms";
import type { CardContent } from "./content";

export interface DayCard {
  date: string;
  /** その日の札の内容。入所中でない日は null */
  content: CardContent | null;
  key: string | null;
  issue: string | null;
}

export interface ResidentCards<R> {
  resident: R & { room: number | null; name: string };
  /** 今日（from）から、horizon 日先までの、日ごとの札 */
  days: readonly DayCard[];
}

export interface LastPrint {
  content_key: string;
  printed_at: string;
}

export type ReprintStatus = "never" | "changed" | "same";

export interface ReprintEntry<R> {
  resident: R & { room: number | null; name: string };
  status: ReprintStatus;
  /** 札が必要になる日（status が same のときは、null） */
  since: string | null;
  /** since の日の札（same のときは、最初の日の札） */
  content: CardContent;
  issue: string | null;
  lastPrintedAt: string | null;
}

export interface ReprintPlan<R> {
  /** 要刷り直し（初めて刷る人、内容が変わる人）。部屋順 */
  needs: ReprintEntry<R>[];
  /** 刷り直し不要（最後に刷った札と、同じ） */
  same: ReprintEntry<R>[];
}

/**
 * 「最後に刷った札」と、「これから使う札」を、比べる。
 *   ・一度も刷っていない人 → never（最初の日から必要）
 *   ・期間（今日から horizon 日先まで）のうち、最初に、最後に刷った札と違う内容になる日 → changed（その日までに、刷り直し）
 *   ・期間中、ずっと、同じ → same
 * 入所中の日が、期間中に 1 日もない人は、対象外。
 * 期間限定の変更は、開始の日に changed、終了の翌日に、元の内容へ戻る（元の札と、また違う）ので、changed になる。
 */
export function planReprints<R>(
  residents: readonly ResidentCards<R>[],
  lastPrints: ReadonlyMap<string, LastPrint>,
  residentId: (r: R & { room: number | null; name: string }) => string,
): ReprintPlan<R> {
  const needs: ReprintEntry<R>[] = [];
  const same: ReprintEntry<R>[] = [];

  for (const rc of residents) {
    const present = rc.days.filter((d): d is DayCard & { content: CardContent; key: string } => d.content !== null && d.key !== null);
    if (present.length === 0) continue;

    const last = lastPrints.get(residentId(rc.resident));
    const first = present[0];

    if (!last) {
      needs.push({ resident: rc.resident, status: "never", since: first.date, content: first.content, issue: first.issue, lastPrintedAt: null });
      continue;
    }

    const changed = present.find((d) => d.key !== last.content_key);
    if (changed) {
      needs.push({ resident: rc.resident, status: "changed", since: changed.date, content: changed.content, issue: changed.issue, lastPrintedAt: last.printed_at });
    } else {
      same.push({ resident: rc.resident, status: "same", since: null, content: first.content, issue: first.issue, lastPrintedAt: last.printed_at });
    }
  }

  const byRoom = (a: ReprintEntry<R>, b: ReprintEntry<R>) =>
    compareRooms(a.resident.room, b.resident.room) || a.resident.name.localeCompare(b.resident.name, "ja");
  needs.sort(byRoom);
  same.sort(byRoom);
  return { needs, same };
}
