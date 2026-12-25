import { describe, expect, it } from "vitest";
import { namesMatch } from "./confirm";

describe("namesMatch（退所の、名前による確認）", () => {
  it("同じ名前なら合う。空白の違い（半角・全角・なし）は、同じ", () => {
    expect(namesMatch("試験 花子", "試験 花子")).toBe(true);
    expect(namesMatch("試験花子", "試験 花子")).toBe(true);
    expect(namesMatch("試験　花子", "試験 花子")).toBe(true);
    expect(namesMatch("  試験 花子  ", "試験 花子")).toBe(true);
  });

  it("全角・半角の英数字は、同じとみなす", () => {
    expect(namesMatch("Ａ 太郎", "A 太郎")).toBe(true);
  });

  it("違う名前・一部だけ・空は、合わない", () => {
    expect(namesMatch("試験", "試験 花子")).toBe(false);
    expect(namesMatch("試験 花", "試験 花子")).toBe(false);
    expect(namesMatch("山田 太郎", "試験 花子")).toBe(false);
    expect(namesMatch("", "試験 花子")).toBe(false);
    expect(namesMatch("   ", "試験 花子")).toBe(false);
    expect(namesMatch(null, "試験 花子")).toBe(false);
  });
});
