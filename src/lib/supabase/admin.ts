import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * 管理者用（サービスロール）の Supabase クライアント。RLS を迂回できる、強い権限の鍵を使う。
 *
 * 使ってよい場所は、次の 3 つだけ。
 *   ・アカウント管理（src/app/(app)/accounts/actions.ts）
 *   ・初回設定（src/app/setup/actions.ts。合言葉 SETUP_TOKEN を確認したあと）
 *   ・Slack の Webhook URL の読み取り（src/lib/slack/webhook.ts）。URL は秘密で、slack_settings は、ログイン中のユーザーには、読めない。
 *     通知を送るサーバーだけが、ここで、読む。
 *   ・鍵は、サーバーの環境変数だけに置く（NEXT_PUBLIC_ を付けない。ブラウザには渡らない）。
 *   ・使う前に、必ず、DB に「呼び出した人が有効なシステム管理者か」を確認してから、呼ぶ。
 *   ・できること（認証側のユーザーの作成・パスワード・ログイン停止）に、使いみちを絞る。
 *     利用者・食箋などのデータは、この鍵で読み書きしない（RLS のとおり、本人の権限で行う）。
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY が設定されていません（アカウント管理には、サーバーの環境変数が必要です）。");
  }
  return createClient<Database>(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
