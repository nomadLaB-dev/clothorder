import { ROLES, isRole, type Role } from "@/lib/auth/roles";

export type CreateAccountParse =
  | { ok: true; value: { email: string; displayName: string; role: Role } }
  | { ok: false; error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(fd: FormData, name: string): string {
  const v = fd.get(name);
  return typeof v === "string" ? v.trim() : "";
}

/** メールアドレスの形式（簡易）と長さ */
export function isValidEmail(email: string): boolean {
  return email.length > 0 && email.length <= 254 && EMAIL_RE.test(email);
}

/** アカウント追加の入力（メールアドレス・表示名・ロール）を検証する */
export function parseCreateAccountForm(fd: FormData): CreateAccountParse {
  const email = text(fd, "email").toLowerCase();
  if (!isValidEmail(email)) {
    return { ok: false, error: "メールアドレスを正しく入力してください。" };
  }
  const displayName = text(fd, "display_name");
  if (!displayName) return { ok: false, error: "表示名を入力してください。" };
  if (displayName.length > 100) return { ok: false, error: "表示名が長すぎます（100 文字まで）。" };

  const role = text(fd, "role");
  if (!isRole(role)) return { ok: false, error: `ロールを選んでください（${ROLES.join("・")}）。` };

  return { ok: true, value: { email, displayName, role } };
}

/** 対象アカウントの ID（UUID）を取り出す。正しくなければ null */
export function parseAccountId(fd: FormData): string | null {
  const id = text(fd, "id");
  return UUID_RE.test(id) ? id : null;
}

/** ロール変更の入力 */
export function parseRoleChange(fd: FormData): { id: string; role: Role } | null {
  const id = parseAccountId(fd);
  const role = text(fd, "role");
  return id && isRole(role) ? { id, role } : null;
}
