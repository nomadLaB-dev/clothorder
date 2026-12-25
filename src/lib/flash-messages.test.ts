import { describe, expect, it } from "vitest";
import {
  mapDbErrorToCode,
  parsePositiveIntParam,
  resolveErrorMessage,
  resolveSavedMessage,
  type ErrorCode,
  type SavedCode,
} from "./flash-messages";

describe("resolveSavedMessage / resolveErrorMessage", () => {
  it("既知の SavedCode を日本語メッセージに変換する", () => {
    const codes: SavedCode[] = [
      "created",
      "updated",
      "deleted",
      "approved",
      "rejected",
      "withdrawn",
      "recorded",
      "used",
      "discarded",
      "read",
      "read_all",
      "deactivated",
      "reactivated",
      "portions_saved",
      "role_changed",
      "account_deactivated",
      "account_reactivated",
      "slack_saved",
      "slack_cleared",
      "slack_test_sent",
      "cancellation_fee_saved",
      "approved_with_fee",
    ];
    for (const c of codes) {
      expect(resolveSavedMessage(c)).toBeTruthy();
    }
  });

  it("既知の ErrorCode を日本語メッセージに変換する", () => {
    const codes: ErrorCode[] = [
      "forbidden",
      "invalid_input",
      "invalid_deadline",
      "invalid_serve_times",
      "not_found",
      "conflict",
      "already_processed",
      "stale_version",
      "invalid_period",
      "past_deadline",
      "incomplete_diet",
      "inactive_master",
      "too_many_items",
      "save_failed",
      "delete_failed",
      "self_change",
      "last_owner",
      "email_taken",
      "admin_unavailable",
      "invalid_slack_webhook",
      "slack_test_failed",
      "invalid_fee_status",
      "invalid_fee_meals",
      "invalid_fee_yen",
      "invalid_fee_note",
      "fee_not_approved",
      "unknown",
    ];
    for (const c of codes) {
      expect(resolveErrorMessage(c)).toBeTruthy();
    }
  });

  it("任意の文字列やプロトタイププロパティは拒否して null を返す", () => {
    expect(resolveSavedMessage(undefined)).toBeNull();
    expect(resolveSavedMessage("")).toBeNull();
    expect(resolveSavedMessage("偽の完了メッセージ")).toBeNull();
    expect(resolveSavedMessage("toString")).toBeNull();
    expect(resolveSavedMessage("__proto__")).toBeNull();

    expect(resolveErrorMessage(undefined)).toBeNull();
    expect(resolveErrorMessage("セッション切れ: https://evil.example")).toBeNull();
    expect(resolveErrorMessage("constructor")).toBeNull();
  });
});

describe("parsePositiveIntParam", () => {
  it("1〜100,000 の正の整数文字列だけを数値として返す", () => {
    expect(parsePositiveIntParam("1")).toBe(1);
    expect(parsePositiveIntParam("42")).toBe(42);
    expect(parsePositiveIntParam("100000")).toBe(100000);
  });

  it("0・負数・先頭ゼロ・文字列混入・上限超過は null を返す", () => {
    expect(parsePositiveIntParam(undefined)).toBeNull();
    expect(parsePositiveIntParam("")).toBeNull();
    expect(parsePositiveIntParam("0")).toBeNull();
    expect(parsePositiveIntParam("01")).toBeNull();
    expect(parsePositiveIntParam("-5")).toBeNull();
    expect(parsePositiveIntParam("10枚")).toBeNull();
    expect(parsePositiveIntParam("100001")).toBeNull();
    expect(parsePositiveIntParam("1.5")).toBeNull();
  });
});

describe("mapDbErrorToCode（アカウント管理）", () => {
  it("自分自身の変更・最後のシステム管理者の保護は、専用のコードになる", () => {
    expect(mapDbErrorToCode({ code: "23514", message: "自分自身のロールは、変更できません" })).toBe("self_change");
    expect(mapDbErrorToCode({ code: "23514", message: "自分自身は、無効にできません" })).toBe("self_change");
    expect(mapDbErrorToCode({ code: "23514", message: "最後のシステム管理者は、変更できません（先に、別のシステム管理者を作ってください）" })).toBe("last_owner");
  });
});

describe("mapDbErrorToCode", () => {
  it("Postgres SQLSTATE を適切な ErrorCode に変換する", () => {
    expect(mapDbErrorToCode({ code: "42501" })).toBe("forbidden");
    expect(mapDbErrorToCode({ code: "23505" })).toBe("conflict");
    expect(mapDbErrorToCode({ code: "23P01" })).toBe("invalid_period");
    expect(mapDbErrorToCode({ code: "23503" })).toBe("inactive_master");
    expect(mapDbErrorToCode({ code: "23502" })).toBe("invalid_input");
    expect(mapDbErrorToCode({ code: "22P02" })).toBe("invalid_input");
    expect(mapDbErrorToCode({ code: "P0002" })).toBe("not_found");
    expect(mapDbErrorToCode({ code: "23514", message: "この依頼は、すでに処理されています（承認待ちではありません）" })).toBe(
      "already_processed",
    );
    expect(mapDbErrorToCode({ code: "23514", message: "一度に記録できるのは、500 枚までです" })).toBe("too_many_items");
    expect(mapDbErrorToCode({ code: "XX000" })).toBe("save_failed");
    expect(mapDbErrorToCode(null)).toBe("unknown");
  });

  it("キャンセル料関連の DB エラーを専用 ErrorCode に変換する", () => {
    expect(mapDbErrorToCode({ code: "23514", message: "承認済みの依頼だけキャンセル料を更新できます" })).toBe(
      "fee_not_approved",
    );
    expect(mapDbErrorToCode({ code: "23514", message: "キャンセル料の対象食数は 1〜100 の整数で指定してください" })).toBe(
      "invalid_fee_meals",
    );
    expect(mapDbErrorToCode({ code: "23514", message: "キャンセル料の金額は 0〜1000000 円で指定してください" })).toBe(
      "invalid_fee_yen",
    );
    expect(mapDbErrorToCode({ code: "23514", message: "キャンセル料のメモは 1000 文字までです" })).toBe(
      "invalid_fee_note",
    );
    expect(mapDbErrorToCode({ code: "23514", message: "キャンセル料の区分を指定してください" })).toBe(
      "invalid_fee_status",
    );
  });
});
