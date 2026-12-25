import { isValidEmail } from "@/lib/accounts/form";
import { validatePasswordRules } from "@/lib/accounts/password-policy";

export interface SetupInput {
  token: string;
  email: string;
  displayName: string;
  password: string;
  siteName: string;
  facilityName: string | null;
  kitchenName: string | null;
}

export type SetupParse = { ok: true; value: SetupInput } | { ok: false; error: string };

const MAX_LENGTH = 100; // DB の文字数の上限と同じ

function text(fd: FormData, name: string): string {
  const v = fd.get(name);
  return typeof v === "string" ? v.trim() : "";
}

/** パスワードは、前後の空白を除かない（入力されたとおりに、使う） */
function raw(fd: FormData, name: string): string {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
}

/**
 * 初回設定の入力（合言葉・最初の管理者・名前）を検証する。
 * 合言葉の正否は、ここでは見ない（サーバー側で、環境変数と比べる）。
 */
export function parseSetupForm(fd: FormData): SetupParse {
  const token = raw(fd, "setup_token");
  const email = text(fd, "email").toLowerCase();
  const displayName = text(fd, "display_name");
  const password = raw(fd, "password");
  const confirm = raw(fd, "confirm_password");
  const siteName = text(fd, "site_name");
  const facilityName = text(fd, "facility_name");
  const kitchenName = text(fd, "kitchen_name");

  if (!token.trim()) return { ok: false, error: "合言葉を入力してください。" };
  if (!isValidEmail(email)) return { ok: false, error: "メールアドレスを正しく入力してください。" };
  if (!displayName) return { ok: false, error: "あなたの表示名を入力してください。" };
  if (!siteName) return { ok: false, error: "表示名を入力してください。" };
  for (const [label, value] of [
    ["表示名", displayName],
    ["表示名", siteName],
    ["施設名", facilityName],
    ["厨房名", kitchenName],
  ] as const) {
    if (value.length > MAX_LENGTH) return { ok: false, error: `${label}が長すぎます（${MAX_LENGTH} 文字まで）。` };
  }

  const rules = validatePasswordRules(password);
  if (!rules.ok) return rules;
  if (password !== confirm) return { ok: false, error: "パスワードと、確認用のパスワードが、一致しません。" };

  return {
    ok: true,
    value: {
      token,
      email,
      displayName,
      password,
      siteName,
      facilityName: facilityName || null,
      kitchenName: kitchenName || null,
    },
  };
}
