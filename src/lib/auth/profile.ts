import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { isRole, type Role } from "./roles";

export interface CurrentProfile {
  id: string;
  displayName: string;
  role: Role;
  /** 画面に出す、この施設の表示名（app_settings.name） */
  siteName: string;
}

export type AuthState =
  | { kind: "anonymous" }
  /** ログインはできているが、有効なプロファイルがない（無効化された、未登録など） */
  | { kind: "no-access" }
  | { kind: "ok"; profile: CurrentProfile };

export type AuthResult = AuthState;

/**
 * ログイン中のユーザーと、そのプロファイルを取得する（1 リクエストにつき 1 回）。
 * getUser() は、Supabase の認証サーバーに問い合わせて検証するため、Cookie の偽造を許さない。
 */
export const getAuthState = cache(async (): Promise<AuthState> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { kind: "anonymous" };

  // RLS により、無効化されたユーザーは、どちらも 0 行になる。
  const [{ data: profile }, { data: settings }] = await Promise.all([
    supabase.from("profiles").select("id, display_name, role, is_active").eq("id", user.id).maybeSingle(),
    supabase.from("app_settings").select("name").maybeSingle(),
  ]);

  if (!profile || !profile.is_active || !isRole(profile.role) || !settings) {
    return { kind: "no-access" };
  }

  return {
    kind: "ok",
    profile: {
      id: profile.id,
      displayName: profile.display_name,
      role: profile.role,
      siteName: settings.name,
    },
  };
});

/**
 * 保護されたページ・Server Action 向けの共通認証ガード。
 * 未ログインは /login、無効アカウントは /no-access に遷移させ、有効なプロファイルだけを返す。
 */
export async function requireAuth(): Promise<Extract<AuthResult, { kind: "ok" }>> {
  const auth = await getAuthState();
  if (auth.kind === "anonymous") redirect("/login");
  if (auth.kind === "no-access") redirect("/no-access");
  return auth;
}
