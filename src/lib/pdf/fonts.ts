import path from "node:path";
import { Font } from "@react-pdf/renderer";
import { splitWordForWrap } from "./wrap";

/**
 * PDF の日本語フォント: Noto Sans JP（SIL Open Font License。ライセンス文は fonts/OFL.txt）。
 * 静的 TTF を同梱している（react-pdf は、可変フォントを扱えない）。PDF には、使った文字だけが埋め込まれる。
 *
 * ファイルは、実行時に fs で読む。Vercel で関数に含めるため、next.config.ts の
 * outputFileTracingIncludes に、フォントの置き場所を書いている（PDF を出すルートごと）。
 */
export const PDF_FONT_FAMILY = "NotoSansJP";

export const PDF_FONT_DIR = path.join(process.cwd(), "src/lib/pdf/fonts");

let registered = false;

/** フォントと折り返しの設定を、react-pdf に登録する（何度呼んでもよい） */
export function registerPdfFonts(): void {
  if (registered) return;
  Font.register({
    family: PDF_FONT_FAMILY,
    fonts: [
      { src: path.join(PDF_FONT_DIR, "NotoSansJP-Regular.ttf"), fontWeight: 400 },
      { src: path.join(PDF_FONT_DIR, "NotoSansJP-Bold.ttf"), fontWeight: 700 },
    ],
  });
  // 長い英数字をハイフンなしで切る・日本語の禁則を守る（wrap.ts）。語ごとに呼ばれる。
  Font.registerHyphenationCallback((word) => splitWordForWrap(word));
  registered = true;
}
