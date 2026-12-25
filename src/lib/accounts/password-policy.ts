/**
 * 自分のパスワードを変更するときの、入力の検証。
 * 規則は、Supabase の設定（supabase/config.toml: 10 文字以上、英大文字・英小文字・数字）と同じ。
 * 最終的な判定は、認証サーバーが行う（ここは、先に、分かりやすい案内を出すため）。
 */
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 72; // 認証サーバー（bcrypt）が扱える上限

export const PASSWORD_POLICY_TEXT = `${MIN_PASSWORD_LENGTH} 文字以上で、英大文字・英小文字・数字を、それぞれ 1 文字以上含めてください。`;

export type PasswordChangeCheck = { ok: true } | { ok: false; error: string };

/** パスワードの規則だけを検証する（長さ・英大文字・英小文字・数字）。確認用との一致などは、見ない */
export function validatePasswordRules(next: string): PasswordChangeCheck {
  if (!next) return { ok: false, error: "パスワードを入力してください。" };
  if (next.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, error: `パスワードが長すぎます（${MAX_PASSWORD_LENGTH} 文字まで）。` };
  }
  if (next.length < MIN_PASSWORD_LENGTH || !/[A-Z]/.test(next) || !/[a-z]/.test(next) || !/[0-9]/.test(next)) {
    return { ok: false, error: `パスワードが規則に合いません。${PASSWORD_POLICY_TEXT}` };
  }
  return { ok: true };
}

export function validateNewPassword(input: { current: string; next: string; confirm: string }): PasswordChangeCheck {
  const { current, next, confirm } = input;

  if (!current) return { ok: false, error: "現在のパスワードを入力してください。" };
  if (!next) return { ok: false, error: "新しいパスワードを入力してください。" };
  if (next.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, error: `パスワードが長すぎます（${MAX_PASSWORD_LENGTH} 文字まで）。` };
  }
  if (next.length < MIN_PASSWORD_LENGTH || !/[A-Z]/.test(next) || !/[a-z]/.test(next) || !/[0-9]/.test(next)) {
    return { ok: false, error: `新しいパスワードが規則に合いません。${PASSWORD_POLICY_TEXT}` };
  }
  if (next !== confirm) return { ok: false, error: "新しいパスワードと、確認用のパスワードが、一致しません。" };
  if (next === current) return { ok: false, error: "新しいパスワードは、現在のパスワードと違うものにしてください。" };
  return { ok: true };
}
