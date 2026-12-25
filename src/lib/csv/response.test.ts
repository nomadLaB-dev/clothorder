import { describe, expect, it } from "vitest";
import { csvErrorResponse, csvResponse } from "./response";

function streamOf(text: string): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

describe("csvResponse", () => {
  it("CSV として、ダウンロードさせ、保存させない設定で返す", async () => {
    const res = csvResponse(streamOf("a,b\r\n"), "操作ログ_20261217.csv");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment;/);
    expect(res.headers.get("Content-Disposition")).toContain("filename*=UTF-8''%E6%93%8D%E4%BD%9C");
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect(await res.text()).toBe("a,b\r\n");
  });
});

describe("csvErrorResponse", () => {
  it("テキストで、指定の状態コードを返す", async () => {
    const res = csvErrorResponse(403, "権限がありません。");
    expect(res.status).toBe(403);
    expect(res.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.text()).toBe("権限がありません。");
  });
});
