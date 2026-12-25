import { describe, expect, it } from "vitest";
import { parseBasicSettingsForm } from "./basic-settings";

function fd(entries: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

describe("基本設定の入力検証", () => {
  it("正しい入力を受け付ける（小数第 1 位まで）", () => {
    expect(parseBasicSettingsForm(fd({ grams_per_go: "150" }))).toEqual({ ok: true, value: { grams_per_go: 150 } });
    expect(parseBasicSettingsForm(fd({ grams_per_go: "148.5" })).ok).toBe(true);
  });

  it.each(["", "abc", "0", "49.9", "500.1", "-150", "150.55", "1e2", " "])("1 合の重さ「%s」は、受け付けない", (g) => {
    expect(parseBasicSettingsForm(fd({ grams_per_go: g })).ok).toBe(false);
  });

  it("上限・下限ちょうどは受け付ける", () => {
    expect(parseBasicSettingsForm(fd({ grams_per_go: "50" })).ok).toBe(true);
    expect(parseBasicSettingsForm(fd({ grams_per_go: "500" })).ok).toBe(true);
  });

  it("項目がなければ、受け付けない", () => {
    expect(parseBasicSettingsForm(new FormData()).ok).toBe(false);
  });
});
