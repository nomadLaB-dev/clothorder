import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const createAdminClient = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => createAdminClient() }));

import { loadWebhookUrl } from "./webhook";

const dbReturns = (webhook_url: string | null) =>
  createAdminClient.mockReturnValue({
    from: () => ({ select: () => ({ maybeSingle: async () => ({ data: webhook_url ? { webhook_url } : null }) }) }),
  });

afterEach(() => {
  vi.unstubAllEnvs();
  createAdminClient.mockReset();
});

describe("loadWebhookUrl", () => {
  it("設定画面の値（DB）が、環境変数より先", async () => {
    vi.stubEnv("SLACK_WEBHOOK_URL", "https://hooks.slack.com/services/ENV");
    dbReturns("https://hooks.slack.com/services/DB");
    expect(await loadWebhookUrl()).toBe("https://hooks.slack.com/services/DB");
  });

  it("DB が未設定なら、環境変数", async () => {
    vi.stubEnv("SLACK_WEBHOOK_URL", "https://hooks.slack.com/services/ENV");
    dbReturns(null);
    expect(await loadWebhookUrl()).toBe("https://hooks.slack.com/services/ENV");
  });

  it("管理用の鍵が未設定で、admin クライアントが投げても、環境変数に落ちる", async () => {
    vi.stubEnv("SLACK_WEBHOOK_URL", "");
    createAdminClient.mockImplementation(() => {
      throw new Error("no key");
    });
    expect(await loadWebhookUrl()).toBeNull();
  });
});
