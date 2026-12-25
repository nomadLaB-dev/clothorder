export type SlackWebhookParse = { ok: true; value: string } | { ok: false; error: string };

/** DB の check（slack_settings.webhook_url）と同じ規則。Slack 以外の URL へ、サーバーが POST しないようにする */
export const SLACK_WEBHOOK_PATTERN = /^https:\/\/hooks\.slack\.com\/(services|workflows|triggers)\/[A-Za-z0-9/_-]+$/;
export const SLACK_WEBHOOK_MAX_LENGTH = 500;

export function isSlackWebhookUrl(value: string): boolean {
  return value.length <= SLACK_WEBHOOK_MAX_LENGTH && SLACK_WEBHOOK_PATTERN.test(value);
}

/** 設定画面の入力（webhook_url）を検証する。前後の空白は除く */
export function parseSlackWebhookForm(fd: FormData): SlackWebhookParse {
  const raw = fd.get("webhook_url");
  const url = typeof raw === "string" ? raw.trim() : "";
  if (!isSlackWebhookUrl(url)) {
    return { ok: false, error: "Slack の Incoming Webhook の URL（https://hooks.slack.com/services/…）を入力してください。" };
  }
  return { ok: true, value: url };
}
