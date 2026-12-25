/**
 * 提供記録の、同じ日・同じ利用者の中の並び順（朝 → 昼 → 夕 → おやつ）。
 * DB の meal 列は text なので、並べ替えると、「朝・昼・おやつ・夕」の順（文字の順）になってしまう。
 * 全体の並びは、DB の順（日付の新しい順 → 階 → 部屋）のまま。連続する、同じ（日付, 利用者）の塊の中だけを、並べ替える。
 */
const MEAL_ORDER: Record<string, number> = { asa: 0, hiru: 1, yoru: 2, snack: 3 };

export function sortMealsWithinResident<T extends { meal_date: string; resident_id: string; meal: string }>(
  rows: readonly T[],
): T[] {
  const out: T[] = [];
  let i = 0;
  while (i < rows.length) {
    let j = i + 1;
    while (j < rows.length && rows[j].meal_date === rows[i].meal_date && rows[j].resident_id === rows[i].resident_id) j++;
    out.push(...rows.slice(i, j).sort((a, b) => (MEAL_ORDER[a.meal] ?? 9) - (MEAL_ORDER[b.meal] ?? 9)));
    i = j;
  }
  return out;
}
