import { compareRooms } from "@/lib/diet/rooms";

/** この余りを、この利用者に出せるか（DB の public.leftover_eligibility と同じ分類） */
export type Eligibility = "ok" | "allergen" | "resident_unconfirmed" | "leftover_unconfirmed" | "not_in_residence";

export const ELIGIBILITY_LABELS: Record<Eligibility, string> = {
  ok: "出せる",
  allergen: "アレルギーがあるため、出せない",
  resident_unconfirmed: "アレルギーが未確認（確認が必要）",
  leftover_unconfirmed: "余りのアレルゲンが未確認",
  not_in_residence: "入所中ではない",
};

export function isEligibility(value: unknown): value is Eligibility {
  return (
    value === "ok" ||
    value === "allergen" ||
    value === "resident_unconfirmed" ||
    value === "leftover_unconfirmed" ||
    value === "not_in_residence"
  );
}

export interface CandidateRow {
  resident_id: string;
  eligibility: string | null;
}

export interface Grouped<T> {
  /** 食べられる人 */
  ok: T[];
  /** アレルギーが未確認の人（別枠。確認が取れるまで、出さない） */
  unconfirmed: T[];
  /** アレルギーがあり、出せない人 */
  blocked: T[];
  /**
   * 余りのアレルゲンが、未確認。この場合は、誰にも出せない。
   * （ok が空になり、画面では、先に余りのアレルゲンを確認するよう示す）
   */
  leftoverUnconfirmed: boolean;
}

/**
 * 「食べられる人」の表示用に、候補を、3 つに分ける（部屋順）。
 * 判定は、DB が行う（ここでは、並べ替えて、分けるだけ）。未知の判定値は、安全のため、「出せない」に入れる。
 */
export function groupCandidates<T extends { id: string; room: number | null; name: string }>(
  rows: readonly CandidateRow[],
  residents: readonly T[],
): Grouped<T> {
  const byId = new Map(residents.map((r) => [r.id, r]));
  const result: Grouped<T> = { ok: [], unconfirmed: [], blocked: [], leftoverUnconfirmed: false };

  for (const row of rows) {
    const resident = byId.get(row.resident_id);
    if (!resident) continue;
    const e = isEligibility(row.eligibility) ? row.eligibility : null;
    if (e === "leftover_unconfirmed") result.leftoverUnconfirmed = true;
    if (e === "ok") result.ok.push(resident);
    else if (e === "resident_unconfirmed") result.unconfirmed.push(resident);
    else if (e === "not_in_residence") continue;
    else result.blocked.push(resident); // allergen / leftover_unconfirmed / 未知の値
  }

  const sort = (list: T[]) =>
    list.sort((a, b) => compareRooms(a.room, b.room) || a.name.localeCompare(b.name, "ja"));
  sort(result.ok);
  sort(result.unconfirmed);
  sort(result.blocked);
  return result;
}
