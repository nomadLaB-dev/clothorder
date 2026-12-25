/** Slack の Block Kit（使う部分だけの型） */
export type SlackBlock =
  | { type: "section"; text: { type: "mrkdwn"; text: string } }
  | { type: "actions"; elements: { type: "button"; text: { type: "plain_text"; text: string }; url: string }[] };

export interface SlackMessage {
  /** 通知のプッシュ・一覧に出る、代替の文 */
  text: string;
  blocks: SlackBlock[];
}

/** Slack の mrkdwn で、特別な意味を持つ文字（& < >）を、無害にする（<!channel> などへの化け防止） */
export function escapeMrkdwn(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * 利用者・マスタなど、人が入力した文字を、メッセージに埋め込めるようにする。
 * メンション・リンクを無効にし、囲みの記号（` と *）で、レイアウトが崩れないようにする。
 */
export function sanitizeText(value: string): string {
  return escapeMrkdwn(value).replace(/`/g, "'").replace(/\*/g, "＊").replace(/\r?\n/g, " ");
}

/**
 * 「詳細」ボタンの基点の URL を、環境変数から決める。
 *   1. APP_BASE_URL（明示の指定。独自ドメインなどで、上書きしたいとき）
 *   2. VERCEL_PROJECT_PRODUCTION_URL（Vercel が自動で入れる、本番のホスト名。`https://` は付いていないので、補う）
 *   3. どちらも無ければ undefined（ボタンを出さない）
 */
export function resolveBaseUrl(env: Record<string, string | undefined>): string | undefined {
  const explicit = env.APP_BASE_URL?.trim();
  if (explicit) return explicit;
  const vercelHost = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (!vercelHost) return undefined;
  return /^https?:\/\//.test(vercelHost) ? vercelHost : `https://${vercelHost}`;
}

/**
 * 「詳細」のリンク先。未ログインなら、本システムが、ログインページ（?next= つき）へ案内し、
 * ログイン後に、この画面へ戻す。基点の URL が未設定なら null（ボタンを出さない）。
 */
export function detailUrl(baseUrl: string | undefined, href: string): string | null {
  const base = baseUrl?.trim().replace(/\/+$/, "");
  if (!base || !/^https?:\/\//.test(base)) return null;
  if (!href.startsWith("/") || href.startsWith("//")) return null;
  return `${base}${href}`;
}

/** 1 つの section に入る文字数の上限は 3000。余裕を持たせる */
const MAX_SECTION_LENGTH = 2800;
const MAX_CONTENT_LINES = 20;

export interface ChangeMessageInput {
  /** 見出し。例: 「変更依頼が届きました」 */
  title: string;
  /** 目立たせる（アレルゲンの削除など）。見出しに :warning: を付ける */
  danger: boolean;
  /** 利用者の氏名（「さん」は、ここで付ける） */
  residentName: string;
  /** 例: 「12/1 朝食～」。なければ null（行を出さない） */
  changeDate: string | null;
  /** 変更内容の行（太字で出す）。空なら、変更内容の欄を出さない */
  lines: readonly string[];
  /** 「詳細」ボタンのリンク先。null ならボタンなし */
  detailUrl: string | null;
}

/**
 * 変更の通知を、Slack のメッセージにする。形式:
 *
 *   @channel
 *   `変更依頼が届きました`
 *   ```
 *   対象者：試験 花子さん
 *   変更日：12/1 朝食～
 *   ```
 *   `変更内容`
 *   *主食：軟飯→ミキサー食*
 */
export function buildChangeMessage(input: ChangeMessageInput): SlackMessage {
  const name = sanitizeText(input.residentName);
  const head = `${input.danger ? ":warning: " : ""}\`${sanitizeText(input.title)}\``;

  const box = [`対象者：${name}さん`, ...(input.changeDate ? [`変更日：${sanitizeText(input.changeDate)}`] : [])];
  // code block の中では、記号の囲みが崩れないよう、``` だけ避ける（sanitizeText が ` を ' にしている）
  const parts = ["<!channel>", head, "```\n" + box.join("\n") + "\n```"];

  if (input.lines.length > 0) {
    const shown = input.lines.slice(0, MAX_CONTENT_LINES).map((l) => `*${sanitizeText(l)}*`);
    const rest = input.lines.length - shown.length;
    if (rest > 0) shown.push(`ほか ${rest} 行。詳細は、アプリで確認してください。`);
    parts.push("`変更内容`", shown.join("\n"));
  }

  let text = parts.join("\n");
  if (text.length > MAX_SECTION_LENGTH) text = `${text.slice(0, MAX_SECTION_LENGTH)}…`;

  const blocks: SlackBlock[] = [{ type: "section", text: { type: "mrkdwn", text } }];
  if (input.detailUrl) {
    blocks.push({ type: "actions", elements: [{ type: "button", text: { type: "plain_text", text: "詳細" }, url: input.detailUrl }] });
  }
  return { text: `${input.title}（${input.residentName}さん）`, blocks };
}
