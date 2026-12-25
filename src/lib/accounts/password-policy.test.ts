import { describe, expect, it } from "vitest";
import { MAX_PASSWORD_LENGTH, validateNewPassword } from "./password-policy";

const ok = { current: "OldPassw0rd1", next: "NewPassw0rd2", confirm: "NewPassw0rd2" };

describe("validateNewPassword", () => {
  it("規則に合い、確認と一致し、現在と違うなら、通る", () => {
    expect(validateNewPassword(ok)).toEqual({ ok: true });
  });

  it("現在・新しいパスワードが空なら、エラー", () => {
    expect(validateNewPassword({ ...ok, current: "" }).ok).toBe(false);
    expect(validateNewPassword({ ...ok, next: "", confirm: "" }).ok).toBe(false);
  });

  it("規則（10 文字以上、英大文字・英小文字・数字）に合わないと、エラー", () => {
    for (const next of ["Short1a", "alllowercase1", "ALLUPPERCASE1", "NoDigitsHereAtAll"]) {
      const r = validateNewPassword({ ...ok, next, confirm: next });
      expect(r.ok).toBe(false);
    }
  });

  it("ちょうど 10 文字なら通る。上限（72 文字）を超えるとエラー", () => {
    expect(validateNewPassword({ ...ok, next: "Abcdefgh12", confirm: "Abcdefgh12" }).ok).toBe(true);
    const tooLong = `Aa1${"x".repeat(MAX_PASSWORD_LENGTH)}`;
    expect(validateNewPassword({ ...ok, next: tooLong, confirm: tooLong }).ok).toBe(false);
  });

  it("確認用と一致しないと、エラー", () => {
    const r = validateNewPassword({ ...ok, confirm: "NewPassw0rd3" });
    expect(r).toMatchObject({ ok: false });
  });

  it("現在と同じパスワードは、エラー", () => {
    const r = validateNewPassword({ current: "SamePassw0rd", next: "SamePassw0rd", confirm: "SamePassw0rd" });
    expect(r).toMatchObject({ ok: false });
  });
});
