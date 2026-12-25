import { compareFloors, compareRooms } from "@/lib/diet/rooms";

/**
 * 配膳一覧の並び替えとグループ化、おやつの階ごとの人数（階が未設定の人は、最後の「階なし」）。
 * 食数・炊飯量の集計は、階では分けない（DB の同じ計算結果をそのまま使う）。ここは、表示の並びと内訳だけ。
 */

interface Placed {
  floor: number | null;
  room: number | null;
  name: string;
}

/** 部屋順: 部屋 → 氏名（階は見ない）。 */
function byRoom(a: Placed, b: Placed): number {
  return compareRooms(a.room, b.room) || a.name.localeCompare(b.name, "ja");
}

/** 階別: 階（小さい順。未設定は最後）→ 部屋 → 氏名。 */
function byFloor(a: Placed, b: Placed): number {
  return compareFloors(a.floor, b.floor) || byRoom(a, b);
}

/** 並び順を指定して、並べ替えた新しい配列を返す（元の配列は変えない）。 */
export function sortRoster<T extends Placed>(rows: readonly T[], sort: "room" | "floor"): T[] {
  return [...rows].sort(sort === "floor" ? byFloor : byRoom);
}

export interface FloorGroup<T> {
  /** 階。未設定（階なし）は null */
  floor: number | null;
  rows: T[];
}

/**
 * 階ごとに分ける。階の小さい順で、階が未設定の人は、最後の 1 グループ（floor = null）にまとめる。
 * グループの中は、部屋 → 氏名の順。
 */
export function groupByFloor<T extends Placed>(rows: readonly T[]): FloorGroup<T>[] {
  const groups: FloorGroup<T>[] = [];
  for (const row of sortRoster(rows, "floor")) {
    const last = groups[groups.length - 1];
    if (last && last.floor === row.floor) last.rows.push(row);
    else groups.push({ floor: row.floor, rows: [row] });
  }
  return groups;
}

export interface FloorCount {
  /** 階。未設定（階なし）は null */
  floor: number | null;
  count: number;
}

/**
 * おやつありの人を、階ごとに数える（階の小さい順。階が未設定の人は、最後の「階なし」）。
 * おやつが 0 人の階は、出さない。
 */
export function countSnackByFloor(rows: ReadonlyArray<{ floor: number | null; snack: boolean }>): FloorCount[] {
  const counts = new Map<number | null, number>();
  for (const row of rows) {
    if (!row.snack) continue;
    counts.set(row.floor, (counts.get(row.floor) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([floor, count]) => ({ floor, count }))
    .sort((a, b) => compareFloors(a.floor, b.floor));
}
