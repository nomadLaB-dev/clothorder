import { beforeEach, describe, expect, it } from "vitest";
import {
  SlidingWindowLimiter,
  checkLoginRateLimit,
  clearEmailRateLimit,
  extractClientIp,
  normalizeEmailKey,
  resetAllLoginRateLimits,
  checkSetupRateLimit,
  resetAllSetupRateLimits,
} from "./rate-limit";

describe("SlidingWindowLimiter", () => {
  it("上限まで許可し、超過したらスライディングウィンドウが過ぎるまで拒否する", () => {
    const limiter = new SlidingWindowLimiter({ windowMs: 60_000, maxAttempts: 3, maxKeys: 10 });
    expect(limiter.consume("k1", 1000)).toEqual({ allowed: true, retryAfterSec: 0, remaining: 2 });
    expect(limiter.consume("k1", 2000)).toEqual({ allowed: true, retryAfterSec: 0, remaining: 1 });
    expect(limiter.consume("k1", 3000)).toEqual({ allowed: true, retryAfterSec: 0, remaining: 0 });

    const blocked = limiter.consume("k1", 4000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(57);

    // 最初の試行 (1000) が 60s 経過して窓から外れると再び許可される
    expect(limiter.consume("k1", 61_001).allowed).toBe(true);
  });

  it("キー数の上限を超えた場合は古いキーを削除してメモリ増加を防ぐ", () => {
    const limiter = new SlidingWindowLimiter({ windowMs: 60_000, maxAttempts: 5, maxKeys: 2 });
    limiter.consume("a", 1000);
    limiter.consume("b", 2000);
    limiter.consume("c", 3000);
    expect(limiter.size).toBe(2);
    // "a" が追い出され、"b"・"c" が残る
    expect(limiter.peek("a", 3000).remaining).toBe(5);
    expect(limiter.peek("b", 3000).remaining).toBe(4);
    expect(limiter.peek("c", 3000).remaining).toBe(4);
  });
});

describe("extractClientIp / normalizeEmailKey", () => {
  const makeHeaders = (entries: Record<string, string>) => ({
    get: (name: string) => entries[name.toLowerCase()] ?? null,
  });

  it("x-forwarded-for の先頭 IP を優先し、なければ x-real-ip を使う", () => {
    expect(extractClientIp(makeHeaders({ "x-forwarded-for": "203.0.113.10, 10.0.0.1" }))).toBe("203.0.113.10");
    expect(extractClientIp(makeHeaders({ "x-real-ip": "198.51.100.5" }))).toBe("198.51.100.5");
    expect(extractClientIp(makeHeaders({}))).toBe("unknown");
  });

  it("制御文字や過度に長いヘッダー値を無害化する", () => {
    const longIp = `${"1".repeat(100)}\r\nX-Injected: 1`;
    const extracted = extractClientIp(makeHeaders({ "x-forwarded-for": longIp }));
    expect(extracted.length).toBeLessThanOrEqual(64);
    expect(extracted).not.toMatch(/[\r\n]/);
  });

  it("メールアドレスの前後空白と大文字・小文字を正規化する", () => {
    expect(normalizeEmailKey("  Staff@Example.JP ")).toBe("staff@example.jp");
  });
});

describe("checkLoginRateLimit", () => {
  beforeEach(() => {
    resetAllLoginRateLimits();
  });

  it("同一メールアドレスへの 11 回目の連続試行を拒否する（IP が違ってもブロック）", () => {
    const base = 1_000_000;
    for (let i = 0; i < 10; i++) {
      expect(checkLoginRateLimit(`203.0.113.${i}`, "User@Example.test", base + i).allowed).toBe(true);
    }
    const blocked = checkLoginRateLimit("203.0.113.99", "user@example.test", base + 20);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);

    // ログイン成功後はメール単位のカウントを解除できる
    clearEmailRateLimit("USER@example.test");
    expect(checkLoginRateLimit("203.0.113.99", "user@example.test", base + 30).allowed).toBe(true);
  });

  it("同一 IP からの 31 回目の連続試行を拒否する（メールアドレスを変えてもブロック）", () => {
    const base = 2_000_000;
    for (let i = 0; i < 30; i++) {
      expect(checkLoginRateLimit("198.51.100.7", `user${i}@example.test`, base + i).allowed).toBe(true);
    }
    expect(checkLoginRateLimit("198.51.100.7", "another@example.test", base + 40).allowed).toBe(false);
  });
});

describe("checkSetupRateLimit（初回設定の合言葉の総当たり対策）", () => {
  beforeEach(() => resetAllSetupRateLimits());

  it("IP ごとに、10 回まで。11 回目は、拒否される", () => {
    for (let i = 0; i < 10; i++) expect(checkSetupRateLimit("1.1.1.1", 1000 + i).allowed).toBe(true);
    const blocked = checkSetupRateLimit("1.1.1.1", 2000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
    expect(checkSetupRateLimit("2.2.2.2", 2000).allowed).toBe(true);
  });

  it("IP を変えても、全体で 30 回までで、止まる（IP の偽装への対策）", () => {
    let allowed = 0;
    for (let i = 0; i < 40; i++) if (checkSetupRateLimit(`10.0.0.${i}`, 1000 + i).allowed) allowed++;
    expect(allowed).toBe(30);
  });

  it("15 分たてば、また、使える", () => {
    for (let i = 0; i < 10; i++) checkSetupRateLimit("1.1.1.1", 1000 + i);
    expect(checkSetupRateLimit("1.1.1.1", 1000 + 16 * 60 * 1000).allowed).toBe(true);
  });
});
