import { describe, expect, it } from "vitest";
import { isSlackWebhookUrl, parseSlackWebhookForm } from "./slack-webhook";

const form = (v: string) => {
  const fd = new FormData();
  fd.set("webhook_url", v);
  return fd;
};

describe("parseSlackWebhookForm", () => {
  it("Slack の Webhook の URL を受け付ける（前後の空白は除く）", () => {
    expect(parseSlackWebhookForm(form("  https://hooks.slack.com/services/T0/B0/abcd  "))).toEqual({
      ok: true,
      value: "https://hooks.slack.com/services/T0/B0/abcd",
    });
    expect(isSlackWebhookUrl("https://hooks.slack.com/workflows/T0/A0/1/abcd")).toBe(true);
  });

  it("Slack 以外・http・空・長すぎる URL は、断る", () => {
    for (const bad of [
      "",
      "https://example.com/services/T0/B0/abcd",
      "http://hooks.slack.com/services/T0/B0/abcd",
      "https://hooks.slack.com.evil.test/services/T0/B0/abcd",
      "https://hooks.slack.com/services/T0/B0/abcd?x=1",
      `https://hooks.slack.com/services/${"a".repeat(500)}`,
    ]) {
      expect(parseSlackWebhookForm(form(bad)).ok, bad).toBe(false);
    }
  });
});
