/**
 * URL クエリパラメータ経由のフラッシュメッセージ辞書。
 * 任意の文字列を ?saved= や ?error= で反映させず、固定のコード値だけをサーバー側で日本語文に解決する
 * （信頼されたドメイン上でのフィッシング・偽警告バナー注入を防ぐ）。
 */

export type SavedCode =
  | "created"
  | "updated"
  | "deleted"
  | "approved"
  | "rejected"
  | "withdrawn"
  | "recorded"
  | "used"
  | "discarded"
  | "read"
  | "read_all"
  | "deactivated"
  | "reactivated"
  | "portions_saved"
  | "role_changed"
  | "account_deactivated"
  | "account_reactivated"
  | "slack_saved"
  | "slack_cleared"
  | "slack_test_sent"
  | "cancellation_fee_saved"
  | "approved_with_fee";

export type ErrorCode =
  | "forbidden"
  | "invalid_input"
  | "invalid_deadline"
  | "invalid_serve_times"
  | "not_found"
  | "conflict"
  | "already_processed"
  | "stale_version"
  | "invalid_period"
  | "past_deadline"
  | "incomplete_diet"
  | "inactive_master"
  | "too_many_items"
  | "save_failed"
  | "delete_failed"
  | "self_change"
  | "last_owner"
  | "email_taken"
  | "admin_unavailable"
  | "invalid_slack_webhook"
  | "slack_test_failed"
  | "invalid_fee_status"
  | "invalid_fee_meals"
  | "invalid_fee_yen"
  | "invalid_fee_note"
  | "fee_not_approved"
  | "unknown";

const SAVED_MESSAGES: Record<SavedCode, string> = {
  created: "登録しました。",
  updated: "変更を保存しました。",
  deleted: "削除しました。",
  approved: "承認しました。内容が反映されました。",
  rejected: "否認しました。何も反映されません。",
  withdrawn: "依頼を取り下げました。",
  recorded: "印刷を記録しました。",
  used: "使用を記録しました。",
  discarded: "廃棄として記録しました。",
  read: "既読にしました。",
  read_all: "すべての通知を既読にしました。",
  deactivated: "無効にしました（新しい入力では選べなくなります）。",
  reactivated: "有効にしました。",
  portions_saved: "提供量を保存しました。",
  role_changed: "ロールを変更しました。",
  account_deactivated: "アカウントを無効にしました。データが見えなくなり、ログインもできなくなります。",
  account_reactivated: "アカウントを有効にしました。",
  slack_saved: "Slack の Webhook URL を保存しました。「テスト送信」で、届くことを確認できます。",
  slack_cleared: "Slack の設定を解除しました。",
  slack_test_sent: "Slack にテストメッセージを送りました。チャンネルを確認してください。",
  cancellation_fee_saved: "キャンセル料の記録を更新しました。",
  approved_with_fee: "依頼を承認し、キャンセル料を記録しました。",
};

const ERROR_MESSAGES: Record<ErrorCode, string> = {
  forbidden: "この操作を行う権限がありません。",
  invalid_input: "入力内容に誤りがあります。内容を確認してください。",
  invalid_deadline:
    "締切の設定に誤りがあります。日数は 0〜14 の整数、時刻は 0〜23 時で入力し、2 段目の日数は、1 段目の日数より小さくしてください。",
  invalid_serve_times:
    "食事の提供時刻に誤りがあります。朝・昼・夕のすべてを時:分で入力し、朝 → 昼 → 夕の順に、遅くなるようにしてください。",
  not_found: "対象が見つかりませんでした。",
  conflict: "同じ内容が、すでに登録されています。",
  already_processed: "この操作は、すでに処理されています。",
  stale_version: "内容が更新されています。画面を読み直してから、もう一度お試しください。",
  invalid_period: "期間の指定が正しくないか、ほかの期間と重なっています。",
  past_deadline: "締切を過ぎているため処理できませんでした。",
  incomplete_diet: "食箋が不完全なため処理できませんでした。",
  inactive_master: "選べない項目が含まれています（無効になった、または存在しません）。",
  too_many_items: "一度に処理できる件数の上限を超えています。",
  save_failed: "保存できませんでした。もう一度お試しください。",
  delete_failed: "削除できませんでした。もう一度お試しください。",
  self_change: "自分自身のロール・有効状態は、変更できません。",
  last_owner: "最後のシステム管理者は、変更できません。先に、別のシステム管理者を作ってください。",
  email_taken: "このメールアドレスは、すでに使われています。",
  admin_unavailable: "アカウントの設定に失敗しました（認証サービスに接続できないか、管理用の設定が不足しています）。管理者に連絡してください。",
  invalid_slack_webhook:
    "Webhook URL の形式が正しくありません。Slack の Incoming Webhook の URL（https://hooks.slack.com/services/…）を、入力してください。",
  slack_test_failed: "テストメッセージを送れませんでした。Webhook URL が未設定、または、無効になっていないか確認してください。",
  invalid_fee_status: "キャンセル料の区分を選んでください。",
  invalid_fee_meals: "対象食数は 1〜100 の整数で入力してください。",
  invalid_fee_yen: "キャンセル料の金額は 0〜1,000,000 の整数で入力してください。",
  invalid_fee_note: "キャンセル料のメモは 1,000 文字以内で入力してください。",
  fee_not_approved: "承認済みの依頼だけキャンセル料を更新できます。",
  unknown: "処理できませんでした。もう一度お試しください。",
};

const POSITIVE_INT_RE = /^[1-9]\d{0,5}$/;
const MAX_POSITIVE_INT = 100_000;

export function resolveSavedMessage(code: string | undefined): string | null {
  if (!code || !Object.prototype.hasOwnProperty.call(SAVED_MESSAGES, code)) return null;
  return SAVED_MESSAGES[code as SavedCode];
}

export function resolveErrorMessage(code: string | undefined): string | null {
  if (!code || !Object.prototype.hasOwnProperty.call(ERROR_MESSAGES, code)) return null;
  return ERROR_MESSAGES[code as ErrorCode];
}

/** ?recorded= などの正の整数パラメータを厳格に検証する（1〜100,000） */
export function parsePositiveIntParam(raw: string | undefined): number | null {
  if (!raw || !POSITIVE_INT_RE.test(raw)) return null;
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 1 || n > MAX_POSITIVE_INT) return null;
  return n;
}

/** DB エラーオブジェクトを安全な ErrorCode に変換する */
export function mapDbErrorToCode(error: unknown): ErrorCode {
  if (!error || typeof error !== "object") return "unknown";
  const maybe = error as { code?: unknown; message?: unknown };
  const code = typeof maybe.code === "string" ? maybe.code : null;
  const message = typeof maybe.message === "string" ? maybe.message : "";

  switch (code) {
    case "42501":
      return "forbidden";
    case "23505":
      return "conflict";
    case "23P01":
      return "invalid_period";
    case "23503":
      return "inactive_master";
    case "23502":
    case "22P02":
      return "invalid_input";
    case "P0002":
      return "not_found";
    case "23514":
    case "P0001": {
      if (message.includes("自分自身")) return "self_change";
      if (message.includes("最後のシステム管理者")) return "last_owner";
      if (message.includes("すでに処理されています") || message.includes("すでに使い切り")) {
        return "already_processed";
      }
      if (message.includes("承認済みの依頼だけ")) {
        return "fee_not_approved";
      }
      if (message.includes("キャンセル料")) {
        if (message.includes("食数")) return "invalid_fee_meals";
        if (message.includes("金額") || message.includes("円")) return "invalid_fee_yen";
        if (message.includes("メモ")) return "invalid_fee_note";
        if (message.includes("区分") || message.includes("状態")) return "invalid_fee_status";
      }
      if (message.includes("対象食数")) {
        return "invalid_fee_meals";
      }
      if (message.includes("開始より前") || message.includes("入所の日時より前") || message.includes("入所中")) {
        return "invalid_period";
      }
      if (message.includes("までです") || message.includes("上限")) {
        return "too_many_items";
      }
      if (message.includes("提供量が、まだ設定されていません") || message.includes("基本食箋がありません")) {
        return "incomplete_diet";
      }
      return "invalid_input";
    }
    default:
      return "save_failed";
  }
}
