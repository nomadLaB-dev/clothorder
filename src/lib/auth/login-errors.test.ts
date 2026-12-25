import { describe, expect, it } from "vitest";
import { LOGIN_DEV_HINT, LOGIN_MESSAGES, classifyLoginError, loginErrorMessage } from "./login-errors";

describe("classifyLoginError", () => {
  it("メールアドレスが無い・パスワードが違う（invalid_credentials）は、認証情報の誤り", () => {
    expect(classifyLoginError({ name: "AuthApiError", code: "invalid_credentials", status: 400 })).toBe("credentials");
  });

  it("停止中のアカウント・メール未確認なども、認証情報の誤りと同じ扱い（アカウントの有無を、推測させない）", () => {
    expect(classifyLoginError({ name: "AuthApiError", code: "user_banned", status: 400 })).toBe("credentials");
    expect(classifyLoginError({ name: "AuthApiError", code: "email_not_confirmed", status: 400 })).toBe("credentials");
  });

  it("接続できない（Supabase が起動していない・接続先の設定違い）は、サービスの問題", () => {
    expect(classifyLoginError({ name: "AuthRetryableFetchError", status: 0 })).toBe("unavailable");
    expect(classifyLoginError({ name: "AuthRetryableFetchError" })).toBe("unavailable");
    expect(classifyLoginError({ name: "AuthUnknownError" })).toBe("unavailable");
    expect(classifyLoginError({ name: "Error" })).toBe("unavailable");
  });

  it("サービス側の障害（5xx）は、サービスの問題", () => {
    expect(classifyLoginError({ name: "AuthApiError", status: 500 })).toBe("unavailable");
    expect(classifyLoginError({ name: "AuthApiError", status: 503 })).toBe("unavailable");
  });

  it("試行回数の上限（429）は、回数制限", () => {
    expect(classifyLoginError({ name: "AuthApiError", code: "over_request_rate_limit", status: 429 })).toBe("rate_limited");
    expect(classifyLoginError({ status: 429 })).toBe("rate_limited");
  });

  it("分からない 4xx は、認証情報の誤りとして扱う（安全側）", () => {
    expect(classifyLoginError({ name: "AuthApiError", status: 422 })).toBe("credentials");
  });
});

describe("loginErrorMessage", () => {
  it("接続の問題は、パスワードの誤りとは、違う文言になる", () => {
    expect(LOGIN_MESSAGES.unavailable).not.toBe(LOGIN_MESSAGES.credentials);
    expect(LOGIN_MESSAGES.unavailable).not.toContain("パスワードが正しくありません");
  });

  it("開発中だけ、確認する場所（Supabase の起動・接続先）を添える。本番では、添えない", () => {
    expect(loginErrorMessage("unavailable", false)).toContain(LOGIN_DEV_HINT);
    expect(loginErrorMessage("unavailable", true)).toBe(LOGIN_MESSAGES.unavailable);
    expect(loginErrorMessage("credentials", false)).toBe(LOGIN_MESSAGES.credentials);
  });
});
