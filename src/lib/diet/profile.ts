/**
 * 利用者の基本食箋（版）から、ある日付に使う版を選ぶ。
 *
 * 注意: 食事（朝・昼・夕）の単位までは見ていない、簡易な選び方。
 * 一覧・詳細の表示用で、食数や炊飯量の計算には使わない（それは、手順 3 の「食箋の計算」で行う）。
 */
export interface VersionedByStart {
  valid_from: string; // YYYY-MM-DD
  valid_from_meal: "asa" | "hiru" | "yoru";
}

const MEAL_ORDER = { asa: 0, hiru: 1, yoru: 2 } as const;

function compareVersions(a: VersionedByStart, b: VersionedByStart): number {
  if (a.valid_from !== b.valid_from) return a.valid_from < b.valid_from ? -1 : 1;
  return MEAL_ORDER[a.valid_from_meal] - MEAL_ORDER[b.valid_from_meal];
}

/** 新しい順に並べる */
export function sortVersionsNewestFirst<T extends VersionedByStart>(versions: readonly T[]): T[] {
  return [...versions].sort((a, b) => compareVersions(b, a));
}

/**
 * 指定日（YYYY-MM-DD）に始まっている版のうち、一番新しいものを返す。
 * まだどの版も始まっていなければ、一番古い版を返す（入所前の登録を表示するため）。
 */
export function pickProfileForDate<T extends VersionedByStart>(
  versions: readonly T[],
  date: string,
): T | null {
  if (versions.length === 0) return null;
  const sorted = sortVersionsNewestFirst(versions);
  return sorted.find((v) => v.valid_from <= date) ?? sorted[sorted.length - 1];
}
