/**
 * PDF の HTTP 応答を作る。
 * 個人の食事・アレルギーの情報を含むので、ブラウザや中継に保存させない（no-store）。
 */

/**
 * Content-Disposition（既定は inline。ダウンロードさせるときは attachment）を作る。
 * 日本語のファイル名は、RFC 5987 の filename* で渡し、古いブラウザ向けに、ASCII だけの filename も付ける。
 */
export function contentDisposition(filename: string, disposition: "inline" | "attachment" = "inline"): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\%;]/g, "_");
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function pdfResponse(body: Uint8Array, filename: string): Response {
  // Buffer は、共有メモリ上の View のことがあるので、コピーして渡す
  return new Response(new Uint8Array(body), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(filename),
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      Pragma: "no-cache",
    },
  });
}

/** 画面ではなく、新しいタブに直接出るので、短い説明だけを返す（日本語。HTML ではなくテキスト） */
export function pdfErrorResponse(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
