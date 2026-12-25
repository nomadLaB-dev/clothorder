import { contentDisposition } from "@/lib/pdf/response";

/**
 * CSV の HTTP 応答を作る。
 * 個人の食事・アレルギーの情報を含むので、ブラウザや中継に保存させない（no-store）。
 * 画面で開かず、ダウンロードさせる（attachment）。
 */
export function csvResponse(body: ReadableStream<Uint8Array>, filename: string): Response {
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": contentDisposition(filename, "attachment"),
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      Pragma: "no-cache",
    },
  });
}

/** 新しいタブ・ダウンロードに直接出るので、短い説明だけを返す（日本語のテキスト） */
export function csvErrorResponse(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
