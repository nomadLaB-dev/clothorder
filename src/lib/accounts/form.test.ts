import { describe, expect, it } from "vitest";
import { parseAccountId, parseCreateAccountForm, parseRoleChange } from "./form";

const form = (entries: Array<[string, string]>) => {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
};
const ID = "7d0a5b9e-2f4c-4a63-9d1e-3b8c6f2a4e10";

describe("parseCreateAccountForm", () => {
  it("メールアドレスは、小文字にそろえ、前後の空白を除く", () => {
    const r = parseCreateAccountForm(form([["email", "  Staff@Example.COM "], ["display_name", " 佐々木 "], ["role", "kitchen"]]));
    expect(r).toEqual({ ok: true, value: { email: "staff@example.com", displayName: "佐々木", role: "kitchen" } });
  });

  it("メールアドレスの形式が正しくない・長すぎるときは、エラー", () => {
    for (const email of ["", "abc", "a@b", "a b@c.d", `${"a".repeat(250)}@x.jp`]) {
      expect(parseCreateAccountForm(form([["email", email], ["display_name", "A"], ["role", "facility"]])).ok).toBe(false);
    }
  });

  it("表示名が空・長すぎるときは、エラー", () => {
    expect(parseCreateAccountForm(form([["email", "a@b.jp"], ["display_name", "  "], ["role", "facility"]])).ok).toBe(false);
    expect(parseCreateAccountForm(form([["email", "a@b.jp"], ["display_name", "あ".repeat(101)], ["role", "facility"]])).ok).toBe(false);
  });

  it("ロールは、owner・facility・kitchen のいずれか（それ以外はエラー）", () => {
    for (const role of ["owner", "facility", "kitchen"]) {
      expect(parseCreateAccountForm(form([["email", "a@b.jp"], ["display_name", "A"], ["role", role]])).ok).toBe(true);
    }
    for (const role of ["", "admin", "superuser"]) {
      expect(parseCreateAccountForm(form([["email", "a@b.jp"], ["display_name", "A"], ["role", role]])).ok).toBe(false);
    }
  });
});

describe("parseAccountId / parseRoleChange", () => {
  it("UUID だけを受け取る", () => {
    expect(parseAccountId(form([["id", ID]]))).toBe(ID);
    expect(parseAccountId(form([["id", "1 or 1=1"]]))).toBeNull();
    expect(parseAccountId(form([]))).toBeNull();
  });

  it("ロール変更は、ID とロールが正しいときだけ", () => {
    expect(parseRoleChange(form([["id", ID], ["role", "kitchen"]]))).toEqual({ id: ID, role: "kitchen" });
    expect(parseRoleChange(form([["id", ID], ["role", "root"]]))).toBeNull();
    expect(parseRoleChange(form([["id", "x"], ["role", "kitchen"]]))).toBeNull();
  });
});
