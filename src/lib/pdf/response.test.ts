import { describe, expect, it } from "vitest";
import { contentDisposition, pdfErrorResponse, pdfResponse } from "./response";

describe("contentDisposition", () => {
  it("日本語のファイル名を、filename*（UTF-8）で渡す", () => {
    const header = contentDisposition("調理指示_2026-12-02.pdf");
    expect(header).toContain("inline;");
    expect(header).toContain("filename*=UTF-8''%E8%AA%BF%E7%90%86%E6%8C%87%E7%A4%BA_2026-12-02.pdf");
  });

  it("ASCII だけの filename も付ける（日本語は _ にする）", () => {
    const header = contentDisposition("調理指示_2026-12-02.pdf");
    // 「調理指示」の 4 文字 + 元の「_」で、下線が 5 つ
    expect(header).toMatch(/filename="_____2026-12-02\.pdf"/);
  });

  it("引用符・セミコロンなど、ヘッダーを壊す文字を入れない", () => {
    const header = contentDisposition('a"b;c\\d.pdf');
    expect(header).toContain('filename="a_b_c_d.pdf"');
    expect(header).not.toMatch(/filename="[^"]*[";\\][^"]*"/);
  });

  it("filename* の予約文字（' ( ) *）を、パーセントエンコードする", () => {
    const header = contentDisposition("a'b(c)*.pdf");
    expect(header).toContain("filename*=UTF-8''a%27b%28c%29%2A.pdf");
  });

  it("既定は inline。ダウンロードさせるときは、attachment を指定できる", () => {
    expect(contentDisposition("x.pdf")).toMatch(/^inline;/);
    expect(contentDisposition("x.csv", "attachment")).toMatch(/^attachment; filename="x\.csv"; filename\*=UTF-8''x\.csv$/);
  });
});

describe("pdfResponse", () => {
  it("PDF として、保存させない設定で返す", async () => {
    const res = pdfResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46]), "x.pdf");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([0x25, 0x50, 0x44, 0x46]));
  });
});

describe("pdfErrorResponse", () => {
  it("テキストで、指定の状態コードを返す", async () => {
    const res = pdfErrorResponse(403, "権限がありません。");
    expect(res.status).toBe(403);
    expect(res.headers.get("Content-Type")).toContain("text/plain");
    expect(await res.text()).toBe("権限がありません。");
  });
});
