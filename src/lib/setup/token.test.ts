import { describe, expect, it } from "vitest";
import { MIN_SETUP_TOKEN_LENGTH, checkSetupToken, isSetupTokenConfigured } from "./token";

const TOKEN = "correct-horse-battery-staple";

describe("checkSetupToken", () => {
  it("合言葉が一致すれば、ok（前後の空白は、無視する）", () => {
    expect(checkSetupToken(TOKEN, TOKEN)).toBe("ok");
    expect(checkSetupToken(`  ${TOKEN}\n`, TOKEN)).toBe("ok");
    expect(checkSetupToken(TOKEN, `${TOKEN}\n`)).toBe("ok");
  });

  it("違う・空・一部だけの入力は、invalid", () => {
    expect(checkSetupToken("wrong-token-value-xxxx", TOKEN)).toBe("invalid");
    expect(checkSetupToken("", TOKEN)).toBe("invalid");
    expect(checkSetupToken(TOKEN.slice(0, -1), TOKEN)).toBe("invalid");
    expect(checkSetupToken(`${TOKEN}x`, TOKEN)).toBe("invalid");
    expect(checkSetupToken(TOKEN.toUpperCase(), TOKEN)).toBe("invalid");
  });

  it("【安全】合言葉が未設定・空・短すぎる（設定ミス）ときは、何を入力しても通らない", () => {
    for (const expected of [undefined, "", "   ", "short", "a".repeat(MIN_SETUP_TOKEN_LENGTH - 1)]) {
      expect(checkSetupToken("", expected)).toBe("not_configured");
      expect(checkSetupToken("short", expected)).toBe("not_configured");
      expect(checkSetupToken(expected ?? "x", expected)).toBe("not_configured");
    }
  });

  it("ちょうど最小の長さなら、使える", () => {
    const min = "a".repeat(MIN_SETUP_TOKEN_LENGTH);
    expect(checkSetupToken(min, min)).toBe("ok");
  });
});

describe("isSetupTokenConfigured", () => {
  it("十分な長さの合言葉があるときだけ、true", () => {
    expect(isSetupTokenConfigured(TOKEN)).toBe(true);
    expect(isSetupTokenConfigured(undefined)).toBe(false);
    expect(isSetupTokenConfigured("short")).toBe(false);
    expect(isSetupTokenConfigured(" ".repeat(40))).toBe(false);
  });
});
