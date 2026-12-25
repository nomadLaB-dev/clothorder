"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { classifyLoginError, loginErrorMessage } from "./login-errors";
import { checkLoginRateLimit, clearEmailRateLimit, extractClientIp } from "./rate-limit";
import { safeNextPath } from "./redirect";

export interface LoginState {
  error: string | null;
  /** 入力し直しの手間を減らすため、エラー時にメールアドレスを返す（パスワードは返さない） */
  email?: string;
}

/**
 * ログイン・ログアウトを、操作ログ（audit_logs）に残す（本人のセッションで、DB の record_auth_event を呼ぶ）。
 * 記録に失敗しても、ログイン・ログアウトは止めない（原因の手がかり（コード）だけを残す）。
 * 無効なアカウント（/no-access からのログアウト）は、権限なし（42501）で断られる。想定内なので、何も残さない。
 */
async function recordAuthEvent(supabase: Awaited<ReturnType<typeof createClient>>, event: "login" | "logout") {
  const { error } = await supabase.rpc("record_auth_event", { p_event: event });
  if (error && error.code !== "42501") {
    console.error(`[auth] ${event} を操作ログに記録できませんでした:`, { code: error.code });
  }
}

const RATE_LIMITED_ERROR = "ログインの試行回数が上限に達しました。しばらく時間をおいてから、もう一度お試しください。";

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "メールアドレスとパスワードを入力してください。", email };
  }

  const clientIp = extractClientIp(await headers());
  const limit = checkLoginRateLimit(clientIp, email);
  if (!limit.allowed) {
    return { error: RATE_LIMITED_ERROR, email };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    // 「メールが存在しない」「パスワードが違う」は、区別して伝えない（同じ文言）。
    // 接続できない・サービスの障害は、パスワードの誤りと、誤解させない文言にして、原因の手がかり（コードだけ）を記録する。
    const failure = classifyLoginError(error);
    if (failure !== "credentials") {
      console.error("[login] 認証サービスのエラー:", { name: error.name, code: error.code, status: error.status });
    }
    return { error: loginErrorMessage(failure, process.env.NODE_ENV === "production"), email };
  }

  await recordAuthEvent(supabase, "login");
  clearEmailRateLimit(email);
  redirect(safeNextPath(formData.get("next")));
}

export async function logout() {
  const supabase = await createClient();
  // 記録は、signOut の前（signOut のあとは、誰の操作か、DB が分からなくなる）
  await recordAuthEvent(supabase, "logout");
  await supabase.auth.signOut();
  redirect("/login");
}
