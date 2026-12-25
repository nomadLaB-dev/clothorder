import { describe, expect, it } from "vitest";
import { safeNextPath } from "./redirect";

describe("safeNextPath", () => {
  it("サイト内のパスは、そのまま使う", () => {
    expect(safeNextPath("/")).toBe("/");
    expect(safeNextPath("/hub")).toBe("/hub");
    expect(safeNextPath("/hub?date=2026-12-10")).toBe("/hub?date=2026-12-10");
  });

  it("外部サイトへの転送は拒否する", () => {
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("//evil.example")).toBe("/");
    expect(safeNextPath("/\\evil.example")).toBe("/");
    expect(safeNextPath("javascript:alert(1)")).toBe("/");
  });

  it("制御文字・改行を含むものは拒否する", () => {
    expect(safeNextPath("/ok\r\nSet-Cookie: a=b")).toBe("/");
    expect(safeNextPath("/ok\u0000")).toBe("/");
  });

  it("文字列以外・空は fallback", () => {
    expect(safeNextPath(undefined)).toBe("/");
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath(123)).toBe("/");
    expect(safeNextPath("")).toBe("/");
  });

  it("ログイン画面自身には戻さない", () => {
    expect(safeNextPath("/login")).toBe("/");
    expect(safeNextPath("/login?next=/x")).toBe("/");
    expect(safeNextPath("/login/")).toBe("/");
    expect(safeNextPath("/login/callback")).toBe("/");
  });

  it("fallback を指定できる", () => {
    expect(safeNextPath("x", "/home")).toBe("/home");
  });
});
