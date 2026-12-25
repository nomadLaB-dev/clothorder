import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("./webhook", () => ({ loadWebhookUrl: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { buildCancellationFeeMessage, notifySlackForCancellationFee, postToSlack } from "./notify";
import { loadWebhookUrl } from "./webhook";

const message = { text: "テスト", blocks: [] };

const sectionText = (m: ReturnType<typeof buildCancellationFeeMessage>) => {
  const s = m.blocks[0];
  return s?.type === "section" ? s.text.text : "";
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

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

describe("buildCancellationFeeMessage", () => {
  it("警告付き見出し・対象者・期間・詳細行・月次一覧 URL を組み立てる", () => {
    const msg = buildCancellationFeeMessage({
      residentName: "山田 太郎",
      kind: "cancellation",
      startDate: "2026-12-25",
      startMeal: "asa",
      endDate: "2026-12-25",
      endMeal: "yoru",
      createdAt: "2026-12-24T12:00:00Z",
      meals: 3,
      yen: 1200,
      note: "当日キャンセルのため",
      baseUrl: "https://clothorder.example.com",
    });

    expect(msg.text).toBe("キャンセル料が発生しました（山田 太郎さん）");
    expect(sectionText(msg)).toBe(
      [
        "<!channel>",
        ":warning: `キャンセル料が発生しました`",
        "```\n対象者：山田 太郎さん\n変更日：2026-12-25（朝から） 〜 2026-12-25（夕まで）\n```",
        "`変更内容`",
        "*依頼の種類：欠食*",
        "*対象食数：3 食*",
        "*金額：1,200 円*",
        "*メモ：当日キャンセルのため*",
      ].join("\n"),
    );
    expect(msg.blocks[1]).toMatchObject({
      type: "actions",
      elements: [
        {
          type: "button",
          text: { type: "plain_text", text: "詳細" },
          url: "https://clothorder.example.com/requests/cancellation-fees?month=2026-12",
        },
      ],
    });
  });

  it("食数・金額・メモが未入力のときは食数とメモを省略し「金額未入力」を出す", () => {
    const msg = buildCancellationFeeMessage({
      residentName: "佐藤 花子",
      kind: "discharge",
      startDate: null,
      startMeal: null,
      endDate: "2026-11-30",
      endMeal: "hiru",
      createdAt: "2026-12-01T01:00:00Z",
      meals: null,
      yen: null,
      note: "   ",
      baseUrl: "https://clothorder.example.com",
    });

    const text = sectionText(msg);
    expect(text).toContain("*依頼の種類：退所*");
    expect(text).toContain("*金額未入力*");
    expect(text).not.toContain("対象食数");
    expect(text).not.toContain("メモ");
    expect(msg.blocks[1]).toMatchObject({
      elements: [{ url: "https://clothorder.example.com/requests/cancellation-fees?month=2026-11" }],
    });
  });

  it("baseUrl が未設定なら詳細ボタンを出さない", () => {
    const msg = buildCancellationFeeMessage({
      residentName: "佐藤 花子",
      kind: "diet_change",
      startDate: "2026-12-10",
      startMeal: "asa",
      endDate: null,
      endMeal: null,
      createdAt: "2026-12-09T10:00:00Z",
      meals: 1,
      yen: 0,
      note: null,
    });
    expect(msg.blocks).toHaveLength(1);
    expect(sectionText(msg)).toContain("*金額：0 円*");
  });
});

describe("notifySlackForCancellationFee", () => {
  function mockSupabaseForRequest(reqRow: Record<string, unknown> | null, residentName = "試験 太郎") {
    const maybeSingleRequest = vi.fn().mockResolvedValue({ data: reqRow, error: null });
    const maybeSingleResident = vi.fn().mockResolvedValue({ data: { name: residentName }, error: null });
    const from = vi.fn((table: string) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: table === "requests" ? maybeSingleRequest : maybeSingleResident,
        })),
      })),
    }));
    vi.mocked(createClient).mockResolvedValue({ from } as unknown as Awaited<ReturnType<typeof createClient>>);
    return { from };
  }

  it("incurred の依頼だけ Slack へ POST する", async () => {
    vi.stubEnv("APP_BASE_URL", "https://clothorder.example.com");
    vi.mocked(loadWebhookUrl).mockResolvedValue("https://hooks.slack.test/fee");
    mockSupabaseForRequest(
      {
        id: "req-1",
        resident_id: "res-1",
        kind: "cancellation",
        start_date: "2026-12-25",
        start_meal: "hiru",
        end_date: "2026-12-25",
        end_meal: "hiru",
        created_at: "2026-12-25T00:00:00Z",
        cancellation_fee_status: "incurred",
        cancellation_fee_meals: 1,
        cancellation_fee_yen: 650,
        cancellation_fee_note: "締切後",
      },
      "山田 太郎",
    );
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);

    await notifySlackForCancellationFee("req-1");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://hooks.slack.test/fee");
    const payload = JSON.parse(init.body);
    expect(payload.text).toBe("キャンセル料が発生しました（山田 太郎さん）");
    expect(payload.blocks[1].elements[0].url).toBe(
      "https://clothorder.example.com/requests/cancellation-fees?month=2026-12",
    );
  });

  it("incurred 以外（checking / none / null）や Webhook 未設定では送信しない", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    vi.mocked(loadWebhookUrl).mockResolvedValue(null);
    await notifySlackForCancellationFee("req-1");
    expect(createClient).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();

    vi.mocked(loadWebhookUrl).mockResolvedValue("https://hooks.slack.test/fee");
    for (const status of ["checking", "none", null]) {
      mockSupabaseForRequest({
        id: "req-2",
        resident_id: "res-1",
        kind: "cancellation",
        start_date: "2026-12-25",
        start_meal: "hiru",
        end_date: null,
        end_meal: null,
        created_at: "2026-12-25T00:00:00Z",
        cancellation_fee_status: status,
        cancellation_fee_meals: null,
        cancellation_fee_yen: null,
        cancellation_fee_note: null,
      });
      await notifySlackForCancellationFee("req-2");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("DB 取得失敗時も例外を投げず個人情報をログに出さない", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(loadWebhookUrl).mockResolvedValue("https://hooks.slack.test/fee");
    vi.mocked(createClient).mockRejectedValue(new Error("secret resident 山田 太郎"));

    await expect(notifySlackForCancellationFee("req-err")).resolves.toBeUndefined();
    expect(errSpy).toHaveBeenCalledWith("Slack へのキャンセル料通知の準備に失敗しました", "Error");
  });
});
