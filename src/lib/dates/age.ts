/**
 * 生年月日から、満年齢を求める（日本時間の暦）。
 * 誕生日の当日に、1 つ年を取る。2 月 29 日生まれは、うるう年でない年は、3 月 1 日に年を取る。
 * 生年月日が空、または、基準の日より未来のときは null。
 */
export function ageOn(birthDate: string | null | undefined, today: string): number | null {
  if (!birthDate) return null;
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!b || !t) return null;

  const [by, bm, bd] = [Number(b[1]), Number(b[2]), Number(b[3])];
  const [ty, tm, td] = [Number(t[1]), Number(t[2]), Number(t[3])];

  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age >= 0 ? age : null;
}

/** 画面に出す、年齢の表記（例: 「87 歳」）。生年月日が未入力なら「—」 */
export function formatAge(birthDate: string | null | undefined, today: string): string {
  const age = ageOn(birthDate, today);
  return age === null ? "—" : `${age} 歳`;
}

/** 画面に出す、生年月日の表記（例: 「1938年5月1日」）。未入力なら「—」 */
export function formatBirthDate(birthDate: string | null | undefined): string {
  const m = birthDate ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate) : null;
  return m ? `${Number(m[1])}年${Number(m[2])}月${Number(m[3])}日` : "—";
}
