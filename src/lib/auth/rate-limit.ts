/**
 * ログイン試行のスライディングウィンドウ方式レートリミッター（IP 単位 + メールアドレス単位）。
 *
 * TODO(security): このインメモリ実装はサーバーインスタンス単位で動作する。
 * Vercel 本番環境（マルチインスタンス）では、Vercel Firewall (WAF) の /login レート制限、
 * または Upstash Redis などの共有ストアによる分散レート制限と併用すること。
 */

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
  remaining: number;
}

export interface LimiterOptions {
  windowMs: number;
  maxAttempts: number;
  maxKeys?: number;
}

const DEFAULT_MAX_KEYS = 5000;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;

export class SlidingWindowLimiter {
  private readonly windowMs: number;
  private readonly maxAttempts: number;
  private readonly maxKeys: number;
  private readonly buckets = new Map<string, number[]>();

  constructor(options: LimiterOptions) {
    this.windowMs = options.windowMs;
    this.maxAttempts = options.maxAttempts;
    this.maxKeys = options.maxKeys ?? DEFAULT_MAX_KEYS;
  }

  private pruneKey(key: string, now: number): number[] {
    const existing = this.buckets.get(key);
    if (!existing) return [];
    const cutoff = now - this.windowMs;
    const recent = existing.filter((ts) => ts > cutoff);
    if (recent.length === 0) {
      this.buckets.delete(key);
      return [];
    }
    if (recent.length !== existing.length) {
      this.buckets.set(key, recent);
    }
    return recent;
  }

  private enforceCapacity(now: number): void {
    if (this.buckets.size < this.maxKeys) return;
    const cutoff = now - this.windowMs;
    for (const [key, timestamps] of this.buckets) {
      if (timestamps.every((ts) => ts <= cutoff)) {
        this.buckets.delete(key);
      }
      if (this.buckets.size < this.maxKeys) return;
    }
    while (this.buckets.size >= this.maxKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      this.buckets.delete(oldestKey);
    }
  }

  peek(key: string, now = Date.now()): RateLimitResult {
    const recent = this.pruneKey(key, now);
    if (recent.length >= this.maxAttempts) {
      const oldest = recent[0];
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - now);
      return {
        allowed: false,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
        remaining: 0,
      };
    }
    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: this.maxAttempts - recent.length,
    };
  }

  consume(key: string, now = Date.now()): RateLimitResult {
    const status = this.peek(key, now);
    if (!status.allowed) return status;

    const recent = this.buckets.get(key) ?? [];
    if (!this.buckets.has(key)) {
      this.enforceCapacity(now);
    } else {
      // LRU 風に最新アクセスを末尾へ移動
      this.buckets.delete(key);
    }
    recent.push(now);
    this.buckets.set(key, recent);

    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: Math.max(0, this.maxAttempts - recent.length),
    };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  clear(): void {
    this.buckets.clear();
  }

  get size(): number {
    return this.buckets.size;
  }
}

export interface HeadersLike {
  get(name: string): string | null;
}

/** リクエストヘッダーからクライアント IP を安全に取り出す（長さ・制御文字を制限） */
export function extractClientIp(headersLike: HeadersLike): string {
  const forwarded = headersLike.get("x-forwarded-for");
  const candidate = forwarded
    ? forwarded.split(",")[0]?.trim()
    : headersLike.get("x-real-ip")?.trim();
  if (!candidate) return "unknown";
  const sanitized = candidate.replace(CONTROL_CHARS_RE, "").trim().slice(0, 64);
  return sanitized || "unknown";
}

export function normalizeEmailKey(email: string): string {
  return email.replace(CONTROL_CHARS_RE, "").trim().toLowerCase().slice(0, 254);
}

/** 施設内の共有回線（同一 NAT IP）からの通常利用を妨げず、総当たり攻撃を抑止するしきい値 */
const WINDOW_MS = 15 * 60 * 1000; // 15 分
const MAX_ATTEMPTS_PER_IP = 30;
const MAX_ATTEMPTS_PER_EMAIL = 10;

const ipLimiter = new SlidingWindowLimiter({ windowMs: WINDOW_MS, maxAttempts: MAX_ATTEMPTS_PER_IP });
const emailLimiter = new SlidingWindowLimiter({ windowMs: WINDOW_MS, maxAttempts: MAX_ATTEMPTS_PER_EMAIL });

/**
 * IP とメールアドレスの両方でレート制限を判定・記録する。
 * いずれかが上限に達している場合は拒否し、もう片方のカウントは増やさない。
 */
export function checkLoginRateLimit(ip: string, email: string, now = Date.now()): RateLimitResult {
  const ipKey = ip.trim().slice(0, 64) || "unknown";
  const emailKey = normalizeEmailKey(email);

  const ipStatus = ipLimiter.peek(ipKey, now);
  const emailStatus = emailKey ? emailLimiter.peek(emailKey, now) : { allowed: true, retryAfterSec: 0, remaining: MAX_ATTEMPTS_PER_EMAIL };

  if (!ipStatus.allowed || !emailStatus.allowed) {
    return {
      allowed: false,
      retryAfterSec: Math.max(ipStatus.retryAfterSec, emailStatus.retryAfterSec),
      remaining: 0,
    };
  }

  const nextIp = ipLimiter.consume(ipKey, now);
  const nextEmail = emailKey ? emailLimiter.consume(emailKey, now) : nextIp;
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.min(nextIp.remaining, nextEmail.remaining),
  };
}

/** ログイン成功時に、そのメールアドレスの失敗カウントを解除する */
export function clearEmailRateLimit(email: string): void {
  const emailKey = normalizeEmailKey(email);
  if (emailKey) emailLimiter.reset(emailKey);
}

/**
 * 初回設定（合言葉の入力）の回数制限。合言葉を、総当たりで探られないようにする。
 * IP ごとに 10 回 / 15 分、全体で 30 回 / 15 分（IP を偽っても、全体の上限で止まる）。
 */
const setupIpLimiter = new SlidingWindowLimiter({ windowMs: WINDOW_MS, maxAttempts: 10 });
const setupGlobalLimiter = new SlidingWindowLimiter({ windowMs: WINDOW_MS, maxAttempts: 30, maxKeys: 1 });

export function checkSetupRateLimit(ip: string, now = Date.now()): RateLimitResult {
  const ipKey = ip.trim().slice(0, 64) || "unknown";
  const ipStatus = setupIpLimiter.peek(ipKey, now);
  const globalStatus = setupGlobalLimiter.peek("global", now);
  if (!ipStatus.allowed || !globalStatus.allowed) {
    return { allowed: false, retryAfterSec: Math.max(ipStatus.retryAfterSec, globalStatus.retryAfterSec), remaining: 0 };
  }
  const nextIp = setupIpLimiter.consume(ipKey, now);
  setupGlobalLimiter.consume("global", now);
  return nextIp;
}

export function resetAllSetupRateLimits(): void {
  setupIpLimiter.clear();
  setupGlobalLimiter.clear();
}

/** テスト用リセット */
export function resetAllLoginRateLimits(): void {
  ipLimiter.clear();
  emailLimiter.clear();
}
