import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { friendlyDbError } from "./db-errors";

/**
 * DB の関数が `raise exception '…'` で出す日本語の案内が、画面で、そのまま（許可リストを通って）表示されること。
 * 許可リストにない文言は、画面では「入力内容に誤りがあります」などの一般的な文言になってしまう。
 * マイグレーションに、新しい文言を足したら、db-errors.ts の許可リストに足す（このテストが、気づかせる）。
 *
 * 画面から起こらない（内部の呼び出しの誤りだけの）文言は、下の一覧に、理由つきで書く。
 */
const INTERNAL_ONLY: ReadonlySet<string> = new Set([
  "期間の開始日と終了日を指定してください", // meal_plan（内部の呼び出し。画面は、日付を必ず渡す）
  "終了日が、開始より前です", // meal_plan（同上）
  "期間限定の変更の形式が正しくありません", // 画面は、形式を必ず守って送る
  "期間限定の変更には、食箋が必要です", // apply_request は、食箋と一緒にしか作らない
  "提供量の形式が正しくありません", // 同上
  "提供量は、0 より大きく 2000 以下の数値で指定してください", // 画面側（masters/config）が、先に検証する
  "水の量は、0 より大きく 5000 以下の数値で指定してください", // 同上（parseWaterMl が、先に検証する）
  "p_edge は start か end です", // private.resolve_stay_slot（内部の呼び出し。insert_request が、固定の値を渡す）
  "札の記録のサイズが上限（4096 バイト）を超えています", // 画面は、1 枚ぶんの小さな内容だけを送る
  "記録する操作の種類が正しくありません", // record_auth_event（アプリのサーバーが、login / logout の固定値だけを渡す）
  "提供記録は、終わった日（昨日まで）だけ記録できます", // private.record_daily_meals（定期処理だけが呼ぶ。画面・API からは呼べない）
  "保存期間（月）は、0 以上で指定してください", // private.archive_old_logs（同上）
]);

const dir = join(process.cwd(), "supabase", "migrations");

function collectMessages(): Map<string, string> {
  const found = new Map<string, string>(); // 文言 → エラーコード
  for (const file of readdirSync(dir).sort()) {
    const sql = readFileSync(join(dir, file), "utf8");
    for (const m of sql.matchAll(/raise exception\s+'((?:[^']|'')*)'(?:\s+using\s+errcode\s*=\s*'([0-9A-Z]{5})')?/g)) {
      const message = m[1].replace(/''/g, "'");
      if (message.startsWith("__") || message.includes("%")) continue; // 内部の目印・書式つき（パターンで別に確認）
      found.set(message, m[2] ?? "P0001");
    }
  }
  return found;
}

describe("DB の文言が、画面に届くこと", () => {
  const messages = collectMessages();

  it("マイグレーションから、文言を拾えている", () => {
    expect(messages.size).toBeGreaterThan(40);
  });

  it("権限・見つからない、以外の文言は、許可リストを通って、そのまま表示される", () => {
    const hidden: string[] = [];
    for (const [message, code] of messages) {
      if (code === "42501" || code === "P0002") continue; // 権限・見つからない: 専用の定型文を出す（意図した置き換え）
      if (INTERNAL_ONLY.has(message)) continue;
      // 内部のテーブル名（「: side_forms」など）を落として表示するもの（意図した正規化）は、同じ案内とみなす
      const expected = message.replace(/: [a-z_]+$/, "");
      const shown = friendlyDbError({ code, message }).replace(/。$/, "");
      if (shown !== message && shown !== expected) hidden.push(`[${code}] ${message}`);
    }
    expect(hidden, `許可リスト（db-errors.ts）に足してください:\n${hidden.join("\n")}`).toEqual([]);
  });

  it("内部だけの文言の一覧に、もう存在しない文言が残っていない", () => {
    const stale = [...INTERNAL_ONLY].filter((m) => !messages.has(m));
    expect(stale).toEqual([]);
  });
});
