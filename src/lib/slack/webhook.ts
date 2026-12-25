import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Slack の Webhook URL を読む。設定画面で保存した値（slack_settings）が先。なければ、環境変数 SLACK_WEBHOOK_URL。
 *
 * slack_settings は、ログイン中のユーザー（介護施設・厨房を含む）には、読めないテーブル（URL は秘密）。
 * 通知を送るサーバーだけが、サービスロールで、ここで読む。
 */
export async function loadWebhookUrl(): Promise<string | null> {
  try {
    const { data } = await createAdminClient().from("slack_settings").select("webhook_url").maybeSingle();
    if (data?.webhook_url) return data.webhook_url;
  } catch {
    // サービスロールの鍵が未設定など。環境変数に、フォールバックする（依頼の送信は、止めない）
  }
  return process.env.SLACK_WEBHOOK_URL || null;
}
