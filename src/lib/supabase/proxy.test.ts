import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CookieOptions } from "@supabase/ssr";

type SetAllCallback = (cookies: Array<{ name: string; value: string; options?: CookieOptions }>) => void;

const auth = {
  getClaims: vi.fn(),
  getUser: vi.fn(),
};
const profileMaybeSingle = vi.fn();
let capturedSetAll: SetAllCallback | undefined;

vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, opts: { cookies?: { setAll?: SetAllCallback } }) => {
    capturedSetAll = opts.cookies?.setAll;
    return {
      auth,
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: profileMaybeSingle,
          }),
        }),
      }),
    };
  },
}));

vi.mock("@/lib/env", () => ({
  env: { supabaseUrl: "http://example.test", supabaseAnonKey: "anon" },
}));

import { hardenCookieOptions, updateSession } from "./proxy";

const request = (path: string) => new NextRequest(new URL(path, "http://localhost:3200"));
const location = (res: Response) => res.headers.get("location");
const originalNodeEnv = process.env.NODE_ENV;

beforeEach(() => {
  auth.getClaims.mockReset();
  auth.getUser.mockReset();
  profileMaybeSingle.mockReset();
  capturedSetAll = undefined;
});

afterEach(() => {
  vi.stubEnv("NODE_ENV", originalNodeEnv ?? "test");
});

describe("updateSession", () => {
  it("未ログインで保護ページを開くと、/login へ（戻り先を付ける）", async () => {
    auth.getClaims.mockResolvedValue({ data: null });
    const res = await updateSession(request("/residents?show=all"));
    expect(res.status).toBe(307);
    expect(location(res)).toBe("http://localhost:3200/login?next=%2Fresidents%3Fshow%3Dall");
    expect(res.headers.get("cache-control")).toBe("no-store, no-cache, must-revalidate, private");
    expect(res.headers.get("pragma")).toBe("no-cache");
  });

  it("未ログインで / を開くと、戻り先なしで /login へ", async () => {
    auth.getClaims.mockResolvedValue({ data: null });
    const res = await updateSession(request("/"));
    expect(location(res)).toBe("http://localhost:3200/login");
  });

  it("未ログインでも、/login と /no-access は開ける（キャッシュ禁止ヘッダー付き）", async () => {
    auth.getClaims.mockResolvedValue({ data: null });
    const loginRes = await updateSession(request("/login"));
    const noAccessRes = await updateSession(request("/no-access"));
    expect(loginRes.status).toBe(200);
    expect(noAccessRes.status).toBe(200);
    expect(loginRes.headers.get("cache-control")).toBe("no-store, no-cache, must-revalidate, private");
    expect(noAccessRes.headers.get("cache-control")).toBe("no-store, no-cache, must-revalidate, private");
  });

  it("ログイン済みなら、保護ページは、そのまま通す（キャッシュ禁止ヘッダー付き）", async () => {
    auth.getClaims.mockResolvedValue({ data: { claims: { sub: "u1" } } });
    const res = await updateSession(request("/masters"));
    expect(res.status).toBe(200);
    expect(auth.getUser).not.toHaveBeenCalled();
    expect(res.headers.get("cache-control")).toBe("no-store, no-cache, must-revalidate, private");
    expect(res.headers.get("pragma")).toBe("no-cache");
  });

  it("ログイン済みかつ有効なプロファイルで /login を開くと、/ へ", async () => {
    auth.getClaims.mockResolvedValue({ data: { claims: { sub: "u1" } } });
    auth.getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    profileMaybeSingle.mockResolvedValue({ data: { is_active: true } });
    const res = await updateSession(request("/login"));
    expect(location(res)).toBe("http://localhost:3200/");
  });

  it("【ループ防止】トークンは有効だが、ユーザーが実在しないとき、/login を表示する（/ へ戻さない）", async () => {
    auth.getClaims.mockResolvedValue({ data: { claims: { sub: "deleted-user" } } });
    auth.getUser.mockResolvedValue({ data: { user: null } });
    const res = await updateSession(request("/login"));
    expect(res.status).toBe(200);
    expect(location(res)).toBeNull();
  });

  it("【ループ防止】プロファイルが無効化（is_active = false）されているとき、/login を表示し / へ戻さない", async () => {
    auth.getClaims.mockResolvedValue({ data: { claims: { sub: "inactive-user" } } });
    auth.getUser.mockResolvedValue({ data: { user: { id: "inactive-user" } } });
    profileMaybeSingle.mockResolvedValue({ data: null });
    const res = await updateSession(request("/login"));
    expect(res.status).toBe(200);
    expect(location(res)).toBeNull();
  });

  it("ログイン済みでも /no-access はそのまま開ける", async () => {
    auth.getClaims.mockResolvedValue({ data: { claims: { sub: "inactive-user" } } });
    const res = await updateSession(request("/no-access"));
    expect(res.status).toBe(200);
    expect(location(res)).toBeNull();
  });

  it("setAll で設定される認証 Cookie に HttpOnly / SameSite=Lax / 12 時間上限が強制される", async () => {
    vi.stubEnv("NODE_ENV", "production");
    auth.getClaims.mockImplementation(async () => {
      capturedSetAll?.([
        {
          name: "sb-auth-token",
          value: "tok",
          options: { httpOnly: false, maxAge: 400 * 24 * 60 * 60, path: "/" },
        },
        {
          name: "sb-clear-token",
          value: "",
          options: { maxAge: 0, path: "/" },
        },
      ]);
      return { data: { claims: { sub: "u1" } } };
    });

    const res = await updateSession(request("/kitchen"));
    const authCookie = res.cookies.get("sb-auth-token");
    const clearCookie = res.cookies.get("sb-clear-token");

    expect(authCookie).toMatchObject({
      value: "tok",
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      maxAge: 43200,
    });
    expect(clearCookie).toMatchObject({
      value: "",
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      maxAge: 0,
    });
  });
});

describe("hardenCookieOptions", () => {
  it("開発環境では secure=false、本番環境では secure=true を設定する", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(hardenCookieOptions({ httpOnly: false })).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      maxAge: 43200,
    });

    vi.stubEnv("NODE_ENV", "production");
    expect(hardenCookieOptions({ maxAge: 3600 })).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      maxAge: 3600,
    });
  });

  it("maxAge=0 の削除用 Cookie を維持する", () => {
    expect(hardenCookieOptions({ maxAge: 0 })).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      maxAge: 0,
    });
  });
});
