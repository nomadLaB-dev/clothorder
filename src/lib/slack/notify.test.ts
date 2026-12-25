import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("./webhook", () => ({ loadWebhookUrl: vi.fn() }));

import { postToSlack } from "./notify";

const message = { text: "テスト", blocks: [] };

afterEach(() => vi.unstubAllGlobals());

describe("postToSlack", () => {
  it("Webhook が未設定なら、送らない", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await postToSlack(message, undefined)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("設定されていれば、JSON で POST する", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);
    expect(await postToSlack(message, "https://hooks.slack.test/x")).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://hooks.slack.test/x");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual(message);
  });

  it("非 2xx・通信エラーでも、例外を投げない", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    expect(await postToSlack(message, "https://hooks.slack.test/x")).toBe(false);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
    expect(await postToSlack(message, "https://hooks.slack.test/x")).toBe(false);
  });
});
