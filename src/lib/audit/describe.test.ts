import { describe, expect, it } from "vitest";
import { AUDIT_CATEGORIES, AUDIT_CATEGORY_OPTIONS, categoryOf, categoryOrExpression } from "./categories";
import { describeAuditLog, diffChanges, stringifyAuditData } from "./describe";

const row = (table_name: string, action: string, old_data: unknown = null, new_data: unknown = null) => ({
  table_name,
  action,
  old_data,
  new_data,
});

describe("categoryOf", () => {
  it("表と操作から、区分が決まる", () => {
    expect(categoryOf(row("requests", "INSERT"))).toBe("request");
    expect(categoryOf(row("residents", "UPDATE"))).toBe("resident");
    expect(categoryOf(row("cooking_types", "INSERT"))).toBe("master");
    expect(categoryOf(row("staple_portions", "UPDATE"))).toBe("master");
    expect(categoryOf(row("staff", "UPDATE"))).toBe("staff");
    expect(categoryOf(row("profiles", "INSERT"))).toBe("account");
    expect(categoryOf(row("app_settings", "UPDATE"))).toBe("settings");
    expect(categoryOf(row("deadline_rules", "UPDATE"))).toBe("settings");
    expect(categoryOf(row("meal_serve_times", "UPDATE"))).toBe("settings");
    expect(categoryOf(row("leftovers", "INSERT"))).toBe("leftover");
  });

  it("auth.users は、操作で分かれる（ログイン・ログアウト／パスワードの再発行）", () => {
    expect(categoryOf(row("auth.users", "LOGIN"))).toBe("auth");
    expect(categoryOf(row("auth.users", "LOGOUT"))).toBe("auth");
    expect(categoryOf(row("auth.users", "UPDATE"))).toBe("account");
  });

  it("知らない表は、null", () => {
    expect(categoryOf(row("unknown_table", "INSERT"))).toBeNull();
  });
});

describe("categoryOrExpression", () => {
  it("操作つきの区分は、and(...) で組む", () => {
    expect(categoryOrExpression("auth")).toBe("and(table_name.in.(auth.users),action.in.(LOGIN,LOGOUT))");
  });

  it("複数の組は、カンマでつなぐ", () => {
    expect(categoryOrExpression("account")).toBe(
      "table_name.in.(profiles),and(table_name.in.(auth.users),action.in.(INSERT,UPDATE,DELETE))",
    );
  });

  it("すべての区分で、式が作れる（空にならない）", () => {
    for (const c of AUDIT_CATEGORIES) expect(categoryOrExpression(c).length).toBeGreaterThan(0);
  });

  it("画面の絞り込み候補から、余り（leftover）は除外する", () => {
    expect(AUDIT_CATEGORY_OPTIONS).not.toContain("leftover");
    expect(AUDIT_CATEGORY_OPTIONS).toEqual(AUDIT_CATEGORIES.filter((c) => c !== "leftover"));
  });
});

describe("describeAuditLog", () => {
  it("ログイン・ログアウト", () => {
    expect(describeAuditLog(row("auth.users", "LOGIN")).title).toBe("ログイン");
    expect(describeAuditLog(row("auth.users", "LOGOUT")).title).toBe("ログアウト");
    expect(describeAuditLog(row("auth.users", "LOGIN")).categoryLabel).toBe("ログイン・ログアウト");
  });

  it("依頼: 送信・承認・否認・取り下げ", () => {
    const base = { kind: "diet_change", status: "pending", auto_applied: false };
    expect(describeAuditLog(row("requests", "INSERT", null, base)).title).toBe("基本食箋の変更の依頼を送信");
    expect(describeAuditLog(row("requests", "INSERT", null, { ...base, kind: "admission", auto_applied: true })).title).toBe(
      "入所の依頼を送信（承認なしで反映）",
    );
    expect(describeAuditLog(row("requests", "UPDATE", base, { ...base, status: "approved" })).title).toBe("基本食箋の変更の依頼を承認");
    expect(describeAuditLog(row("requests", "UPDATE", base, { ...base, status: "rejected" })).title).toBe("基本食箋の変更の依頼を否認");
    expect(describeAuditLog(row("requests", "UPDATE", base, { ...base, status: "withdrawn" })).title).toBe("基本食箋の変更の依頼を取り下げ");
  });

  it("依頼: キャンセル料の記録を更新（status が変わらないとき専用タイトルと日本語ラベル）", () => {
    const before = {
      kind: "cancellation",
      status: "approved",
      cancellation_fee_status: "checking",
      cancellation_fee_meals: null,
      cancellation_fee_yen: null,
      cancellation_fee_note: null,
      cancellation_fee_updated_by: null,
      cancellation_fee_updated_at: null,
    };
    const after = {
      ...before,
      cancellation_fee_status: "incurred",
      cancellation_fee_meals: 2,
      cancellation_fee_yen: 1200,
      cancellation_fee_note: "直前キャンセル",
      cancellation_fee_updated_by: "u-kitchen",
      cancellation_fee_updated_at: "2026-12-25T10:00:00Z",
    };

    const d = describeAuditLog(row("requests", "UPDATE", before, after));
    expect(d.title).toBe("キャンセル料の記録を更新");
    expect(d.changes).toEqual([
      { key: "cancellation_fee_status", label: "キャンセル料", before: "確認中", after: "キャンセル料あり" },
      { key: "cancellation_fee_meals", label: "対象食数", before: "（なし）", after: "2" },
      { key: "cancellation_fee_yen", label: "金額（円）", before: "（なし）", after: "1200" },
      { key: "cancellation_fee_note", label: "キャンセル料メモ", before: "（なし）", after: "直前キャンセル" },
    ]);

    // 承認と同時にキャンセル料を記録したときは「承認」タイトルを維持しつつ差分にキャンセル料が出る
    const approveWithFee = describeAuditLog(
      row(
        "requests",
        "UPDATE",
        { kind: "cancellation", status: "pending", cancellation_fee_status: null },
        { kind: "cancellation", status: "approved", cancellation_fee_status: "none" },
      ),
    );
    expect(approveWithFee.title).toBe("欠食の依頼を承認");
    expect(approveWithFee.changes).toContainEqual({
      key: "cancellation_fee_status",
      label: "キャンセル料",
      before: "（なし）",
      after: "キャンセル料なし",
    });
  });

  it("利用者の追加・変更", () => {
    expect(describeAuditLog(row("residents", "INSERT", null, { name: "山田 太郎" })).title).toBe("利用者を追加（山田 太郎）");
    const d = describeAuditLog(row("residents", "UPDATE", { name: "山田 太郎", room: 101 }, { name: "山田 太郎", room: 105 }));
    expect(d.title).toBe("利用者の情報を変更（山田 太郎）");
    expect(d.changes).toEqual([{ key: "room", label: "部屋", before: "101", after: "105" }]);
  });

  it("マスタの変更は、マスタ画面と同じ名前で出す。有効・無効の切り替えは、言葉を変える", () => {
    expect(describeAuditLog(row("side_forms", "INSERT", null, { name: "とろみ" })).title).toBe("マスタ「副食の形態」を追加（とろみ）");
    expect(
      describeAuditLog(row("side_forms", "UPDATE", { name: "とろみ", is_active: true }, { name: "とろみ", is_active: false })).title,
    ).toBe("マスタ「副食の形態」を無効にした（とろみ）");
  });

  it("設定・提供量", () => {
    expect(describeAuditLog(row("app_settings", "UPDATE", { facility_name: "A" }, { facility_name: "B" })).title).toBe("施設の設定を変更");
    expect(describeAuditLog(row("deadline_rules", "UPDATE")).title).toBe("締切の設定を変更");
    expect(describeAuditLog(row("meal_serve_times", "UPDATE")).title).toBe("提供時刻を変更");
    expect(describeAuditLog(row("slack_settings", "INSERT")).title).toBe("Slack 通知の設定を変更");
    expect(describeAuditLog(row("slack_settings", "DELETE")).title).toBe("Slack 通知の設定を解除");
    expect(describeAuditLog(row("staple_portions", "UPDATE")).title).toBe("主食の提供量を変更");
  });

  it("アカウント: ロール変更・無効化・パスワードの再発行（対象の名前つき）", () => {
    const a = { display_name: "施設花子", role: "facility", is_active: true };
    expect(describeAuditLog(row("profiles", "INSERT", null, a)).title).toBe("アカウントを追加（施設花子）");
    const role = describeAuditLog(row("profiles", "UPDATE", a, { ...a, role: "kitchen" }));
    expect(role.title).toBe("ロールを変更（施設花子）");
    expect(role.changes).toEqual([{ key: "role", label: "ロール", before: "介護施設", after: "厨房" }]);
    expect(describeAuditLog(row("profiles", "UPDATE", a, { ...a, is_active: false })).title).toBe("アカウントを無効にした（施設花子）");

    const reset = describeAuditLog(row("auth.users", "UPDATE", null, { event: "password_reset" }), {
      recordId: "u1",
      accountNames: new Map([["u1", "施設花子"]]),
    });
    expect(reset.title).toBe("パスワードを再発行（施設花子）");
    expect(reset.category).toBe("account");
  });

  it("余りの使い切り・廃棄", () => {
    const a = { name: "鶏そぼろ", status: "active" };
    expect(describeAuditLog(row("leftovers", "UPDATE", a, { ...a, status: "used_up" })).title).toBe("余りを使い切った（鶏そぼろ）");
    expect(describeAuditLog(row("leftovers", "UPDATE", a, { ...a, status: "discarded" })).title).toBe("余りを廃棄（鶏そぼろ）");
  });

  it("知らない表でも、落ちずに、表と操作を出す", () => {
    const d = describeAuditLog(row("mystery", "DELETE"));
    expect(d.title).toBe("mystery を DELETE");
    expect(d.categoryLabel).toBe("その他");
  });
});

describe("diffChanges", () => {
  it("自動で変わる項目（updated_at など）は、変更に数えない", () => {
    expect(diffChanges("residents", { room: 1, updated_at: "a", updated_by: "x" }, { room: 1, updated_at: "b", updated_by: "y" })).toEqual([]);
  });

  it("空は「（なし）」、真偽値は「はい／いいえ」、依頼の状態は日本語", () => {
    expect(diffChanges("restrictions", { is_active: true, note: "x" }, { is_active: false, note: null })).toEqual([
      { key: "is_active", label: "有効", before: "はい", after: "いいえ" },
      { key: "note", label: "メモ", before: "x", after: "（なし）" },
    ]);
    expect(diffChanges("requests", { status: "pending" }, { status: "approved" })).toEqual([
      { key: "status", label: "状態", before: "承認待ち", after: "承認済み" },
    ]);
  });

  it("【安全】パスワードに当たる項目は、出さない", () => {
    expect(diffChanges("x", { password: "a", encrypted_password: "b", n: 1 }, { password: "c", encrypted_password: "d", n: 2 })).toEqual([
      { key: "n", label: "n", before: "1", after: "2" },
    ]);
  });

  it("長い値は、200 文字で省略する", () => {
    const [c] = diffChanges("x", { memo: "a" }, { memo: "あ".repeat(500) });
    expect(c.after.length).toBe(201);
    expect(c.after.endsWith("…")).toBe(true);
  });
});

describe("stringifyAuditData", () => {
  it("JSON 文字列にする。なければ空。パスワードに当たるキーは、除く", () => {
    expect(stringifyAuditData(null)).toBe("");
    expect(stringifyAuditData({ room: 101, password: "secret" })).toBe('{"room":101}');
  });
});
