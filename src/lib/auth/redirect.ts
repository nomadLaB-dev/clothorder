/**
 * ログイン後の戻り先（?next=）を検証する。
 * 同じサイト内のパスだけを許可し、外部サイトへの転送（オープンリダイレクト）を防ぐ。
 */
export function safeNextPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string") return fallback;
  // 先頭が "/" で、"//"（プロトコル相対）や "/\"（バックスラッシュ）で始まらないものだけ
  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback;
  // 制御文字・改行を含むものは拒否
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  // ログイン画面自身には戻さない（ループ防止）
  if (value === "/login" || value.startsWith("/login?") || value.startsWith("/login/")) return fallback;
  return value;
}
