import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import type { Database } from "@/lib/database.types";

/** ログインなしで見られるパス */
const PUBLIC_PATHS = ["/login", "/no-access", "/setup"];

/** 共有 PC での長期セッション残留を防ぐため、認証 Cookie の有効期限上限を 12 時間に制限する */
const MAX_AUTH_COOKIE_AGE_SECONDS = 43200;

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** 認証 Cookie に HttpOnly / SameSite=Lax / Secure（本番） / 12 時間上限を強制する */
export function hardenCookieOptions(options?: CookieOptions): CookieOptions {
  const isClearing = options?.maxAge !== undefined && options.maxAge <= 0;
  return {
    ...options,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    ...(isClearing
      ? { maxAge: 0 }
      : { maxAge: Math.min(options?.maxAge ?? MAX_AUTH_COOKIE_AGE_SECONDS, MAX_AUTH_COOKIE_AGE_SECONDS) }),
  };
}

/** 共有 PC のブラウザキャッシュ・戻るボタン経由で要配慮個人情報が残らないようにする */
function applyNoCacheHeaders(res: NextResponse): NextResponse {
  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.headers.set("Pragma", "no-cache");
  return res;
}

/**
 * すべてのリクエストの前に実行する。
 *  1. セッション（Cookie）を更新する（期限が近いトークンの再発行）
 *  2. 未ログインなら /login へ、有効なプロファイルを持つログイン済みユーザーが /login を開いたら / へ移動する
 *  3. ページレスポンスに Cache-Control: no-store を付与する
 *
 * ここは「入口の案内」であり、権限の本体ではない。
 * 本当のアクセス制御は、DB 側の RLS と RPC で行う。
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, hardenCookieOptions(options));
        }
      },
    },
  });

  // getClaims() は、トークンの署名を検証してから中身を返す。
  const { data } = await supabase.auth.getClaims();
  const isLoggedIn = Boolean(data?.claims);
  const { pathname } = request.nextUrl;

  if (!isLoggedIn && !isPublic(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const next = `${pathname}${request.nextUrl.search}`;
    if (next !== "/") url.searchParams.set("next", next);
    return applyNoCacheHeaders(redirectWithCookies(url, response));
  }

  if (isLoggedIn && pathname === "/login") {
    // トークンの署名が正しくても、ユーザーが削除・無効化（profiles.is_active = false）されていることがある。
    // その場合に「/login → /（画面側が /no-access または /login へ）→ /login …」とループしないよう、
    // 認証サーバーと有効なプロファイルの両方が確認できたときだけ / へ移動する。
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("is_active")
        .eq("id", user.id)
        .maybeSingle();
      if (profile?.is_active) {
        const url = request.nextUrl.clone();
        url.pathname = "/";
        url.search = "";
        return applyNoCacheHeaders(redirectWithCookies(url, response));
      }
    }
  }

  return applyNoCacheHeaders(response);
}

/** リダイレクトのレスポンスにも、更新したセッションの Cookie を引き継ぐ。 */
function redirectWithCookies(url: URL, from: NextResponse) {
  const redirect = NextResponse.redirect(url);
  for (const cookie of from.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }
  return redirect;
}
