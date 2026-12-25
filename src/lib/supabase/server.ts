import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { env } from "@/lib/env";
import type { Database } from "@/lib/database.types";

/** 共有 PC での長期セッション残留を防ぐため、認証 Cookie の有効期限上限を 12 時間に制限する */
const MAX_AUTH_COOKIE_AGE_SECONDS = 43200;

function hardenCookieOptions(options?: CookieOptions): CookieOptions {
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

/**
 * サーバー（Server Component / Server Action / Route Handler）用の Supabase クライアント。
 * ログイン中のユーザーのセッション（Cookie）で動くため、DB 側の RLS がそのまま効く。
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, hardenCookieOptions(options));
          }
        } catch {
          // Server Component からは Cookie を書けない。
          // セッションの更新は proxy.ts で行っているので、ここでは無視してよい。
        }
      },
    },
  });
}
