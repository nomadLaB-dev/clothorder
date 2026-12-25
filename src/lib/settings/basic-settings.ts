export type BasicSettingsParse =
  | { ok: true; value: { grams_per_go: number } }
  | { ok: false; error: string };

// 1 合の米の重さ（g）。DB は 0 より大きければ通すが、現実離れした値は、入力ミスとして止める
export const GRAMS_PER_GO_MIN = 50;
export const GRAMS_PER_GO_MAX = 500;

/**
 * 基本設定（1 合のグラム数）の入力を検証する。
 * 検食は、利用者の「検食」行（食箋で設定）にしたので、ここには、ない。
 */
export function parseBasicSettingsForm(fd: FormData): BasicSettingsParse {
  const gramsRaw = fd.get("grams_per_go");

  const grams = typeof gramsRaw === "string" && /^\d+(\.\d)?$/.test(gramsRaw.trim()) ? Number(gramsRaw.trim()) : NaN;
  if (!Number.isFinite(grams) || grams < GRAMS_PER_GO_MIN || grams > GRAMS_PER_GO_MAX) {
    return {
      ok: false,
      error: `1 合の重さは、${GRAMS_PER_GO_MIN}〜${GRAMS_PER_GO_MAX} g（小数第 1 位まで）で入力してください。`,
    };
  }

  return { ok: true, value: { grams_per_go: grams } };
}
