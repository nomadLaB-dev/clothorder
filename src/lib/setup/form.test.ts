import { describe, expect, it } from "vitest";
import { parseSetupForm } from "./form";

const base: Array<[string, string]> = [
  ["setup_token", "any-token-value-here"],
  ["email", "Admin@Example.com"],
  ["display_name", "管理者"],
  ["password", "StrongPassw0rd"],
  ["confirm_password", "StrongPassw0rd"],
  ["site_name", "サンプル施設 × サンプル厨房"],
  ["facility_name", "サンプル施設"],
  ["kitchen_name", "サンプル厨房"],
];

const form = (entries: Array<[string, string]>) => {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
};

const without = (name: string) => base.filter(([k]) => k !== name);
const replace = (name: string, value: string): Array<[string, string]> => base.map(([k, v]) => [k, k === name ? value : v]);

describe("parseSetupForm", () => {
  it("正しい入力を受け取る（メールアドレスは小文字にそろえる）", () => {
    expect(parseSetupForm(form(base))).toEqual({
      ok: true,
      value: {
        token: "any-token-value-here",
        email: "admin@example.com",
        displayName: "管理者",
        password: "StrongPassw0rd",
        siteName: "サンプル施設 × サンプル厨房",
        facilityName: "サンプル施設",
        kitchenName: "サンプル厨房",
      },
    });
  });

  it("施設名・厨房名は、空にできる（空なら null）", () => {
    const r = parseSetupForm(form(replace("facility_name", "  ").map(([k, v]) => [k, k === "kitchen_name" ? "" : v] as [string, string])));
    expect(r.ok && r.value.facilityName).toBeNull();
    expect(r.ok && r.value.kitchenName).toBeNull();
  });

  it("必須項目（合言葉・メール・表示名・表示名）が欠けると、エラー", () => {
    for (const name of ["setup_token", "email", "display_name", "site_name"]) {
      expect(parseSetupForm(form(without(name))).ok, name).toBe(false);
    }
    expect(parseSetupForm(form(replace("setup_token", "   "))).ok).toBe(false);
  });

  it("メールアドレスの形式が正しくないと、エラー", () => {
    for (const email of ["abc", "a@b", "a b@c.d"]) expect(parseSetupForm(form(replace("email", email))).ok).toBe(false);
  });

  it("【安全】パスワードが規則（10 文字以上、英大文字・小文字・数字）に合わないと、エラー", () => {
    for (const pw of ["Short1a", "alllowercase1", "ALLUPPERCASE1", "NoDigitsHereAtAll", ""]) {
      const r = parseSetupForm(form(replace("password", pw).map(([k, v]) => [k, k === "confirm_password" ? pw : v] as [string, string])));
      expect(r.ok, pw).toBe(false);
    }
  });

  it("確認用のパスワードと違うと、エラー。パスワードの前後の空白は、除かない", () => {
    expect(parseSetupForm(form(replace("confirm_password", "StrongPassw0rd2"))).ok).toBe(false);
    const spaced = parseSetupForm(
      form(replace("password", " StrongPassw0rd ").map(([k, v]) => [k, k === "confirm_password" ? " StrongPassw0rd " : v] as [string, string])),
    );
    expect(spaced.ok && spaced.value.password).toBe(" StrongPassw0rd ");
  });

  it("名前が 100 文字を超えると、エラー（DB の上限と同じ）", () => {
    const long = "あ".repeat(101);
    for (const name of ["display_name", "site_name", "facility_name", "kitchen_name"]) {
      expect(parseSetupForm(form(replace(name, long))).ok, name).toBe(false);
    }
  });
});
