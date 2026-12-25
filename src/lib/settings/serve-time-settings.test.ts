import { describe, expect, it } from "vitest";
import { parseServeTimeSettingsForm } from "./serve-time-settings";

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

const ok = { serve_time_asa: "07:30", serve_time_hiru: "12:00", serve_time_yoru: "18:00" };

describe("parseServeTimeSettingsForm", () => {
  it("朝 < 昼 < 夕 の時刻を、DB の関数の引数の名前で返す", () => {
    expect(parseServeTimeSettingsForm(form(ok))).toEqual({
      ok: true,
      value: { p_asa: "07:30", p_hiru: "12:00", p_yoru: "18:00" },
    });
  });

  it("時刻が足りない・形式が正しくない場合は、エラー", () => {
    expect(parseServeTimeSettingsForm(form({ ...ok, serve_time_hiru: "" })).ok).toBe(false);
    expect(parseServeTimeSettingsForm(form({ ...ok, serve_time_yoru: "25:00" })).ok).toBe(false);
    expect(parseServeTimeSettingsForm(new FormData()).ok).toBe(false);
  });

  it("順序が合わない場合（同じ時刻・逆順）は、エラー", () => {
    expect(parseServeTimeSettingsForm(form({ ...ok, serve_time_hiru: "07:30" })).ok).toBe(false);
    expect(parseServeTimeSettingsForm(form({ ...ok, serve_time_asa: "13:00" })).ok).toBe(false);
  });
});
