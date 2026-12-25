/**
 * ログインの失敗を、「認証情報の誤り」と「接続・サービスの問題」に分ける。
 *
 *   ・認証情報の誤り（メールアドレスが無い・パスワードが違う・停止中のアカウントなど）は、
 *     「どれが違うか」を伝えない、同じ文言にする（アカウントの有無を、推測させない）。
 *   ・認証サービスに繋がらない・サービス側の障害は、「パスワードの誤り」と誤解させない文言にする。
 *     （Supabase が起動していない、接続先の設定が違う、などのとき、パスワードを疑って、時間を無駄にしない）
 */
export type LoginFailure = "credentials" | "rate_limited" | "unavailable";

export interface AuthErrorLike {
  name?: string | null;
  code?: string | null;
  status?: number | null;
}

export function classifyLoginError(error: AuthErrorLike): LoginFailure {
  if (error.code === "over_request_rate_limit" || error.code === "over_email_send_rate_limit" || error.status === 429) {
    return "rate_limited";
  }
  if (error.code === "invalid_credentials") return "credentials";

  // 接続できない（fetch の失敗）・原因不明・サービス側の障害
  const noResponse = error.status === undefined || error.status === null || error.status === 0;
  if (
    error.name === "AuthRetryableFetchError" ||
    error.name === "AuthUnknownError" ||
    (noResponse && error.name !== "AuthApiError") ||
    (typeof error.status === "number" && error.status >= 500)
  ) {
    return "unavailable";
  }

  return "credentials";
}

export const LOGIN_MESSAGES: Record<LoginFailure, string> = {
  credentials: "メールアドレスまたはパスワードが正しくありません。",
  rate_limited: "ログインの試行回数が上限に達しました。しばらく時間をおいてから、もう一度お試しください。",
  unavailable: "ログインのサービスに接続できませんでした。しばらくしてから、もう一度お試しください。",
};

/** 開発中だけ、原因の手がかり（Supabase の起動・接続先）を足す */
export const LOGIN_DEV_HINT =
  "（開発中の環境では、`supabase start` で Supabase が起動していることと、.env.local の接続先が `supabase status -o env` の値と同じことを確認してください）";

export function loginErrorMessage(failure: LoginFailure, isProduction: boolean): string {
  const base = LOGIN_MESSAGES[failure];
  return failure === "unavailable" && !isProduction ? `${base}${LOGIN_DEV_HINT}` : base;
}
