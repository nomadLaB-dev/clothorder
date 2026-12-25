export type FacilityParse =
  | { ok: true; value: { name: string; facility_name: string | null; kitchen_name: string | null } }
  | { ok: false; error: string };

const MAX_LENGTH = 100; // DB の文字数の上限（app_settings_*_len_check）と同じ

function text(fd: FormData, name: string): string {
  const v = fd.get(name);
  return typeof v === "string" ? v.trim() : "";
}

/**
 * 施設の設定（表示名・施設名・厨房名）の入力を検証する。
 *   ・表示名は必須（サイドバー・ホームに出る。介護施設のスタッフにも見える）
 *   ・施設名（通知の文面に出る）・厨房名は、空にできる（空なら null）
 */
export function parseFacilityForm(fd: FormData): FacilityParse {
  const name = text(fd, "name");
  const facility = text(fd, "facility_name");
  const kitchen = text(fd, "kitchen_name");

  if (!name) return { ok: false, error: "表示名を入力してください。" };
  for (const [label, value] of [
    ["表示名", name],
    ["施設名", facility],
    ["厨房名", kitchen],
  ] as const) {
    if (value.length > MAX_LENGTH) return { ok: false, error: `${label}が長すぎます（${MAX_LENGTH} 文字まで）。` };
  }

  return { ok: true, value: { name, facility_name: facility || null, kitchen_name: kitchen || null } };
}
