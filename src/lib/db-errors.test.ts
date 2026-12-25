import { describe, expect, it } from "vitest";
import { friendlyDbError } from "./db-errors";

describe("friendlyDbError", () => {
  it("権限エラー", () => {
    expect(friendlyDbError({ code: "42501", message: "permission denied for table x" })).toBe(
      "この操作を行う権限がありません。",
    );
  });

  it("重複・期間の重なり", () => {
    expect(friendlyDbError({ code: "23505" })).toContain("すでに登録");
    expect(friendlyDbError({ code: "23P01" })).toContain("重なっています");
  });

  it("DB の関数が出した既知の業務メッセージはそのまま返し、内部テーブル名は落とす", () => {
    expect(
      friendlyDbError({ code: "23514", message: "米を使う炊き方には、量の指定が必要です" }),
    ).toBe("米を使う炊き方には、量の指定が必要です");

    const masterErr = friendlyDbError({
      code: "23503",
      message: "選べないマスタが含まれています（無効、または存在しません）: side_forms",
    });
    expect(masterErr).toBe("選べないマスタが含まれています（無効、または存在しません）。");
    expect(masterErr).not.toContain("side_forms");

    expect(
      friendlyDbError({ code: "23514", message: "残りは 3 食です。それより多くは使えません" }),
    ).toBe("残りは 3 食です。それより多くは使えません");
  });

  it("日本語を含んでいても、生の Postgres 内部エラーはそのまま出さない", () => {
    const checkErr = friendlyDbError({
      code: "23514",
      message: 'new row for relation "residents" violates check constraint "氏名_check"',
    });
    expect(checkErr).toBe("入力内容に誤りがあります。内容を確認してください。");
    expect(checkErr).not.toContain("residents");

    const nullErr = friendlyDbError({
      code: "23502",
      message: 'null value in column "氏名" of relation "residents" violates not-null constraint',
    });
    expect(nullErr).toBe("入力内容に誤りがあります。内容を確認してください。");

    const fkErr = friendlyDbError({
      code: "23503",
      message: 'insert or update on table "利用" violates foreign key constraint "fk_x"',
    });
    expect(fkErr).toContain("選べない項目が含まれています");
    expect(fkErr).not.toContain("fk_x");
  });

  it("P0001 は安全なカスタム日本語メッセージのみ許可し、内部センチネルや英語エラーは隠す", () => {
    expect(friendlyDbError({ code: "P0001", message: "一度に保存できるのは 200 件までです。" })).toBe(
      "一度に保存できるのは 200 件までです。",
    );
    expect(friendlyDbError({ code: "P0001", message: "__dry_run_ok__" })).toBe(
      "入力内容に誤りがあります。内容を確認してください。",
    );
    expect(friendlyDbError({ code: "P0001", message: 'relation "secret_table" failed' })).toBe(
      "入力内容に誤りがあります。内容を確認してください。",
    );
  });

  it("英語の内部メッセージは、画面に出さない", () => {
    const text = friendlyDbError({
      code: "23514",
      message: 'new row for relation "x" violates check constraint "y"',
    });
    expect(text).not.toContain("violates");
    expect(text).toContain("入力内容に誤り");
  });

  it("キャンセル料の業務エラーメッセージをそのまま返す", () => {
    expect(
      friendlyDbError({ code: "23514", message: "承認済みの依頼だけキャンセル料を更新できます" }),
    ).toBe("承認済みの依頼だけキャンセル料を更新できます");
    expect(
      friendlyDbError({ code: "23514", message: "キャンセル料の対象食数は、1〜100 の範囲で指定してください" }),
    ).toBe("キャンセル料の対象食数は、1〜100 の範囲で指定してください");
    expect(
      friendlyDbError({ code: "23514", message: "キャンセル料（円）は、0〜1000000 の範囲で指定してください" }),
    ).toBe("キャンセル料（円）は、0〜1000000 の範囲で指定してください");
    expect(
      friendlyDbError({ code: "23514", message: "キャンセル料メモが長すぎます（1000 文字までです）" }),
    ).toBe("キャンセル料メモが長すぎます（1000 文字までです）");
  });

  it("未知のエラー・null は、定型文", () => {
    expect(friendlyDbError({ code: "XX000", message: "internal" })).toContain("保存できませんでした");
    expect(friendlyDbError(null)).toContain("保存できませんでした");
  });
});
