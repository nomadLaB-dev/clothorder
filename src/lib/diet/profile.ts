/**
 * 利用者の基本食箋（版）から、ある日付に使う版を選ぶ。
 *
 * 注意: 食事（朝・昼・夕）の単位までは見ていない、簡易な選び方。
 * 一覧・詳細の表示用で、食数や炊飯量の計算には使わない（それは、手順 3 の「食箋の計算」で行う）。
 */
export interface VersionedByStart {
  valid_from: string; // YYYY-MM-DD
  valid_from_meal: "asa" | "hiru" | "yoru";
  /** 版を作った時刻。同じ開始の版（訂正）があるときは、後から作った版を使う */
  created_at: string;
}

const MEAL_ORDER = { asa: 0, hiru: 1, yoru: 2 } as const;

function compareStarts(a: VersionedByStart, b: VersionedByStart): number {
  if (a.valid_from !== b.valid_from) return a.valid_from < b.valid_from ? -1 : 1;
  return MEAL_ORDER[a.valid_from_meal] - MEAL_ORDER[b.valid_from_meal];
}

function compareVersions(a: VersionedByStart, b: VersionedByStart): number {
  const byStart = compareStarts(a, b);
  if (byStart !== 0) return byStart;
  // DB が返す時刻の文字列は、そのまま比べられる（マイクロ秒まで残る。Date にすると落ちる）
  if (a.created_at === b.created_at) return 0;
  return a.created_at < b.created_at ? -1 : 1;
}

/** 開始（日と食事）が同じ版か */
export function isSameStart(a: VersionedByStart, b: VersionedByStart): boolean {
  return compareStarts(a, b) === 0;
}

/** 新しい順に並べる */
export function sortVersionsNewestFirst<T extends VersionedByStart>(versions: readonly T[]): T[] {
  return [...versions].sort((a, b) => compareVersions(b, a));
}

/**
 * 指定日（YYYY-MM-DD）に始まっている版のうち、一番新しいものを返す。
 * まだどの版も始まっていなければ、開始が一番早い版を返す（入所前の登録を表示するため）。
 * どちらも、同じ開始の版があるときは、後から作った版（訂正した版）を返す。
 */
export function pickProfileForDate<T extends VersionedByStart>(
  versions: readonly T[],
  date: string,
): T | null {
  if (versions.length === 0) return null;
  const sorted = sortVersionsNewestFirst(versions);
  const started = sorted.find((v) => v.valid_from <= date);
  if (started) return started;
  const earliest = sorted[sorted.length - 1];
  return sorted.find((v) => isSameStart(v, earliest)) ?? earliest;
}
