"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { friendlyDbError } from "@/lib/db-errors";
import { checkSetupRateLimit, extractClientIp } from "@/lib/auth/rate-limit";
import { checkSetupToken } from "@/lib/setup/token";
import { parseSetupForm } from "@/lib/setup/form";
import { isSetupNeeded } from "@/lib/setup/queries";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export interface SetupState {
  error: string | null;
  /** 入力し直しの手間を減らすため、エラー時に返す（合言葉とパスワードは、返さない） */
  values?: { email: string; displayName: string; siteName: string; facilityName: string; kitchenName: string };
}

const RATE_LIMITED = "試行回数が上限に達しました。しばらく時間をおいてから、もう一度お試しください。";
const WRONG_TOKEN = "合言葉が正しくありません。";
const NOT_CONFIGURED =
  "サーバーに、初回設定の合言葉（環境変数 SETUP_TOKEN。16 文字以上）が、設定されていません。設定して、サーバーを再起動してから、もう一度お試しください。";
const ALREADY_DONE = "初期設定は、すでに済んでいます。ログイン画面から、ログインしてください。";
const ADMIN_UNAVAILABLE =
  "設定に失敗しました（認証サービスに接続できないか、サーバーの管理用の設定（SUPABASE_SERVICE_ROLE_KEY）が不足しています）。";

function echo(fd: FormData): SetupState["values"] {
  const get = (name: string) => (typeof fd.get(name) === "string" ? String(fd.get(name)).trim() : "");
  return {
    email: get("email"),
    displayName: get("display_name"),
    siteName: get("site_name"),
    facilityName: get("facility_name"),
    kitchenName: get("kitchen_name"),
  };
}

/**
 * 初回設定: 最初の管理者（owner）を作り、施設の名前を設定する。
 *   1. 回数制限 → 入力の検証 → 合言葉の確認（サーバーの環境変数と比べる）
 *   2. まだ設定されていないことを確認
 *   3. 認証側にユーザーを作り、DB の setup_first_owner で、管理者として登録し、施設の名前を設定する
 *      （登録に失敗したら、作ったユーザーを取り消す）
 *   4. そのまま、ログインして、ホームへ
 * 強い権限の鍵を使うのは、合言葉を確認したあとだけ。
 */
export async function setupAction(_prev: SetupState, formData: FormData): Promise<SetupState> {
  const values = echo(formData);

  const limit = checkSetupRateLimit(extractClientIp(await headers()));
  if (!limit.allowed) return { error: RATE_LIMITED, values };

  const parsed = parseSetupForm(formData);
  if (!parsed.ok) return { error: parsed.error, values };
  const input = parsed.value;

  const token = checkSetupToken(input.token, process.env.SETUP_TOKEN);
  if (token === "not_configured") return { error: NOT_CONFIGURED, values };
  if (token === "invalid") return { error: WRONG_TOKEN, values };

  if (!(await isSetupNeeded())) return { error: ALREADY_DONE, values };

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return { error: ADMIN_UNAVAILABLE, values };
  }

  const created = await admin.auth.admin.createUser({ email: input.email, password: input.password, email_confirm: true });
  if (created.error || !created.data.user) {
    const code = created.error?.code;
    if (code === "email_exists" || code === "user_already_exists") {
      return { error: "このメールアドレスは、すでに使われています。", values };
    }
    if (code === "weak_password") return { error: "パスワードが規則に合いません。もっと長く、複雑なものにしてください。", values };
    console.error("[setup] ユーザーを作成できませんでした:", { code, status: created.error?.status });
    return { error: ADMIN_UNAVAILABLE, values };
  }
  const userId = created.data.user.id;

  const { error } = await admin.rpc("setup_first_owner", {
    p_user_id: userId,
    p_display_name: input.displayName,
    p_name: input.siteName,
    // 空なら、DB の関数が null にする
    p_facility_name: input.facilityName ?? "",
    p_kitchen_name: input.kitchenName ?? "",
  });
  if (error) {
    // 画面には、定型文しか出ないため、原因が分かるよう、サーバーのログに残す（入力値は、出さない）
    console.error("[setup] 管理者を登録できませんでした:", { code: error.code, message: error.message });
    // 登録できなかったら、作ったユーザーを取り消す（ログインだけできて、何も見えない状態を残さない）
    await admin.auth.admin.deleteUser(userId);
    return { error: friendlyDbError(error), values };
  }

  // そのまま、ログインする（失敗したら、ログイン画面へ）
  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({ email: input.email, password: input.password });
  redirect(signInError ? "/login" : "/");
}
