"use server";

import { headers } from "next/headers";
import { requireAuth } from "@/lib/auth/profile";
import { checkLoginRateLimit, clearEmailRateLimit, extractClientIp } from "@/lib/auth/rate-limit";
import { validateNewPassword } from "@/lib/accounts/password-policy";
import { createClient } from "@/lib/supabase/server";

export interface PasswordFormState {
  error: string | null;
  done?: boolean;
}

const WRONG_CURRENT = "現在のパスワードが正しくありません。";
const RATE_LIMITED = "試行回数が上限に達しました。しばらく時間をおいてから、もう一度お試しください。";
const FAILED = "パスワードを変更できませんでした。もう一度お試しください。";

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
}

/**
 * 自分のパスワードの変更。
 *   1. 入力を検証する（規則・確認用・現在と違うこと）
 *   2. 現在のパスワードで、もう一度、本人確認をする（ログインと同じ試行回数の制限つき。
 *      ログイン中の画面を、他の人に使われても、パスワードを変えられないようにする）
 *   3. パスワードを変える。ほかの端末のログインは、すべて無効にする（このブラウザは、そのまま）
 * パスワードは、保存も、記録も、しない。
 */
export async function changePasswordAction(_prev: PasswordFormState, formData: FormData): Promise<PasswordFormState> {
  await requireAuth();

  const current = field(formData, "current_password");
  const next = field(formData, "new_password");
  const confirm = field(formData, "confirm_password");

  const check = validateNewPassword({ current, next, confirm });
  if (!check.ok) return { error: check.error };

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const email = userData.user?.email;
  if (!email) return { error: FAILED };

  const limit = checkLoginRateLimit(extractClientIp(await headers()), email);
  if (!limit.allowed) return { error: RATE_LIMITED };

  const verified = await supabase.auth.signInWithPassword({ email, password: current });
  if (verified.error) return { error: WRONG_CURRENT };

  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) {
    if (error.code === "same_password") return { error: "新しいパスワードは、現在のパスワードと違うものにしてください。" };
    if (error.code === "weak_password") return { error: "新しいパスワードが規則に合いません。もっと長く、複雑なものにしてください。" };
    return { error: FAILED };
  }

  // ほかの端末のログインを、無効にする（このブラウザのログインは、残る）
  await supabase.auth.signOut({ scope: "others" });
  clearEmailRateLimit(email);

  return { error: null, done: true };
}
