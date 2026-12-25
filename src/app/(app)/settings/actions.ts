"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { mapDbErrorToCode, type ErrorCode, type SavedCode } from "@/lib/flash-messages";
import { parseBasicSettingsForm } from "@/lib/settings/basic-settings";
import { parseDeadlineSettingsForm } from "@/lib/settings/deadline-settings";
import { parseServeTimeSettingsForm } from "@/lib/settings/serve-time-settings";
import { parseFacilityForm } from "@/lib/settings/form";
import { parseSlackWebhookForm } from "@/lib/settings/slack-webhook";
import { postToSlack } from "@/lib/slack/notify";
import { loadWebhookUrl } from "@/lib/slack/webhook";
import { createClient } from "@/lib/supabase/server";

function backSaved(code: SavedCode): never {
  redirect(`/settings?saved=${code}`);
}

function backError(code: ErrorCode): never {
  redirect(`/settings?error=${code}`);
}

/**
 * 施設の設定（表示名・施設名・厨房名）の変更。システム管理者だけ。
 * 権限の本体は、DB（app_settings の更新ポリシー）。ここは、案内と入力の検証。
 */
export async function updateFacilityAction(formData: FormData) {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageSettings")) backError("forbidden");

  const parsed = parseFacilityForm(formData);
  if (!parsed.ok) backError("invalid_input");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_settings")
    .update(parsed.value)
    .eq("id", true)
    .select("id");
  if (error) backError(mapDbErrorToCode(error));
  // 権限がない場合は、エラーにならず 0 行になる（RLS）
  if (!data || data.length === 0) backError("forbidden");

  revalidatePath("/", "layout");
  backSaved("updated");
}

/**
 * 基本設定（1 合のグラム数）の変更。システム管理者だけ。
 */
export async function updateBasicSettingsAction(formData: FormData) {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageSettings")) backError("forbidden");

  const parsed = parseBasicSettingsForm(formData);
  if (!parsed.ok) backError("invalid_input");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_settings")
    .update(parsed.value)
    .eq("id", true)
    .select("id");
  if (error) backError(mapDbErrorToCode(error));
  if (!data || data.length === 0) backError("forbidden");

  revalidatePath("/", "layout");
  backSaved("updated");
}

/**
 * 締切の設定（日数 2 段・時刻）の変更。システム管理者だけ。
 * 権限の本体は、DB（deadline_rules の更新ポリシーは owner だけ。保存の関数 update_deadline_rules も owner 以外を断る）。
 * ここは、案内と入力の検証。入力の範囲と「2 段目 < 1 段目」は、DB の check・トリガーも、同じ規則で拒否する。
 */
export async function updateDeadlineSettingsAction(formData: FormData) {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageSettings")) backError("forbidden");

  const parsed = parseDeadlineSettingsForm(formData);
  if (!parsed.ok) backError("invalid_deadline");

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_deadline_rules", parsed.value);
  // 権限がない場合は、DB の関数が 42501 を返す（→ forbidden）
  if (error) backError(mapDbErrorToCode(error));

  revalidatePath("/", "layout");
  backSaved("updated");
}

/**
 * 食事の提供時刻（朝・昼・夕）の変更。システム管理者だけ。
 * 権限の本体は、DB（meal_serve_times の更新ポリシーは owner だけ。保存の関数 update_serve_times も owner 以外を断る）。
 * ここは、案内と入力の検証。順序（朝 < 昼 < 夕）は、DB のトリガーも、同じ規則で拒否する。
 * 変えても、確定済みの入所・退所の食事（start_meal / end_meal）は、動かない。
 */
export async function updateServeTimeSettingsAction(formData: FormData) {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageSettings")) backError("forbidden");

  const parsed = parseServeTimeSettingsForm(formData);
  if (!parsed.ok) backError("invalid_serve_times");

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_serve_times", parsed.value);
  // 権限がない場合は、DB の関数が 42501 を返す（→ forbidden）
  if (error) backError(mapDbErrorToCode(error));

  revalidatePath("/", "layout");
  backSaved("updated");
}

/**
 * Slack の Webhook URL の保存。システム管理者だけ。
 * URL は秘密。権限の本体は、DB の関数（set_slack_webhook は owner 以外を断る）。URL を、メッセージ・ログ・クエリには出さない。
 */
export async function saveSlackWebhookAction(formData: FormData) {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageSettings")) backError("forbidden");

  const parsed = parseSlackWebhookForm(formData);
  if (!parsed.ok) backError("invalid_slack_webhook");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_slack_webhook", { p_url: parsed.value });
  if (error) backError(mapDbErrorToCode(error));

  revalidatePath("/settings");
  backSaved("slack_saved");
}

/** Slack の設定の解除（システム管理者だけ）。環境変数 SLACK_WEBHOOK_URL があれば、そちらが使われる。 */
export async function clearSlackWebhookAction() {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageSettings")) backError("forbidden");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_slack_webhook", { p_url: "" });
  if (error) backError(mapDbErrorToCode(error));

  revalidatePath("/settings");
  backSaved("slack_cleared");
}

/** Slack へのテスト送信（システム管理者だけ）。いま使われている Webhook（画面の設定 → 環境変数の順）へ送る。 */
export async function testSlackWebhookAction() {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageSettings")) backError("forbidden");

  const url = await loadWebhookUrl();
  const ok = await postToSlack(
    {
      text: "ClothOrder: テスト送信です。",
      blocks: [{ type: "section", text: { type: "mrkdwn", text: "*ClothOrder: テスト送信です。*\nこのメッセージが見えれば、Slack 通知の設定は正しく動いています。" } }],
    },
    url,
  );
  if (!ok) backError("slack_test_failed");

  backSaved("slack_test_sent");
}
