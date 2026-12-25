import { splitWordForWrap } from "@/lib/pdf/wrap";

/**
 * 文字を、決まった大きさの枠（幅 × 高さ）に、収める（食札 PDF 用の純関数）。
 *
 * PDF の札は、寸法が固定で、はみ出した文字は紙に出ない。そこで、枠に収まる最大の文字の大きさを
 * 先に決める。最小の大きさでも収まらないときは、「…」で省略して、省略したことを返す
 * （印刷前の画面で、気づけるようにするため）。
 *
 * 幅は、同梱のフォント（Noto Sans JP Bold）の、実際の文字幅から見積もる。
 * 折り返しは、PDF の描画と同じ規則（wrap.ts: 英数字の連続は途中で切れる・日本語は禁則）で数える。
 */

/** ASCII（0x20〜0x7E）の文字幅。Noto Sans JP Bold の advanceWidth（1/1000 em） */
const ASCII_BOLD_WIDTHS = [
  227, 370, 574, 590, 590, 963, 740, 325, 378, 378, 507, 590,
  325, 370, 325, 387, 590, 590, 590, 590, 590, 590, 590, 590,
  590, 590, 325, 325, 590, 590, 590, 514, 1007, 641, 681, 656,
  714, 615, 585, 717, 757, 330, 568, 686, 578, 853, 749, 770,
  667, 770, 682, 624, 625, 748, 619, 915, 627, 580, 613, 378,
  387, 378, 590, 567, 626, 591, 644, 527, 644, 581, 372, 597,
  640, 304, 306, 604, 315, 964, 641, 626, 644, 644, 437, 495,
  421, 637, 576, 863, 562, 574, 511, 378, 296, 378, 590,
];

/** 見積もりの誤差（カーニングなど）を吸収する余裕。枠の幅の、この割合までしか使わない */
const WIDTH_SAFETY = 0.97;

/** 1 文字の幅（em）。半角カナは 0.5、ASCII は表のとおり、それ以外（漢字・かな・全角）は 1 */
export function charWidthEm(ch: string): number {
  const code = ch.codePointAt(0) ?? 0;
  if (code >= 0x20 && code <= 0x7e) return ASCII_BOLD_WIDTHS[code - 0x20] / 1000;
  if (code >= 0xff61 && code <= 0xff9f) return 0.5;
  return 1;
}

export function textWidthEm(text: string): number {
  let w = 0;
  for (const ch of text) w += charWidthEm(ch);
  return w;
}

interface Piece {
  text: string;
  width: number;
  space: boolean;
}

function pieces(paragraph: string): Piece[] {
  const out: Piece[] = [];
  for (const segment of paragraph.split(/( +)/)) {
    if (segment === "") continue;
    if (segment.trim() === "") {
      out.push({ text: segment, width: textWidthEm(segment), space: true });
      continue;
    }
    for (const part of splitWordForWrap(segment)) {
      out.push({ text: part.string, width: textWidthEm(part.string), space: false });
    }
  }
  return out;
}

/**
 * 幅（em 単位）に収まるように、行に分ける。つなげると、元の文字列に戻る（行末の空白は、行に含める）。
 * 改行（\n）は、そのまま改行にする。
 */
export function wrapLines(text: string, widthEm: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    let lineWidth = 0;
    const flush = () => {
      lines.push(line);
      line = "";
      lineWidth = 0;
    };
    for (const piece of pieces(paragraph)) {
      if (piece.space) {
        line += piece.text; // 行末の空白は、はみ出してよい（行頭の空白は、幅を数えない）
        if (lineWidth > 0) lineWidth += piece.width;
        continue;
      }
      if (lineWidth + piece.width <= widthEm) {
        line += piece.text;
        lineWidth += piece.width;
        continue;
      }
      if (lineWidth > 0) flush();
      if (piece.width <= widthEm) {
        line = piece.text;
        lineWidth = piece.width;
        continue;
      }
      // 1 つのかたまりが、1 行より長いとき（極端に狭い枠）は、1 文字ずつ
      for (const ch of piece.text) {
        const w = charWidthEm(ch);
        if (lineWidth + w > widthEm && lineWidth > 0) flush();
        line += ch;
        lineWidth += w;
      }
    }
    flush();
  }
  return lines;
}

export interface FitOptions {
  text: string;
  /** 枠の幅・高さ（pt） */
  width: number;
  height: number;
  /** 文字の大きさの上限・下限（pt） */
  maxFont: number;
  minFont: number;
  /** 行の高さ（文字の大きさの何倍か） */
  lineHeight: number;
  /** 行数の上限（省略可） */
  maxLines?: number;
  /**
   * 指定すると、通常の探し方（収まる中で、いちばん大きい文字）の前に、この順で試す。
   * 「n 行以内で、minFont 以上の大きさに収まる」ものがあれば、それを選ぶ。
   * 短い言葉（主食の名前など）が、最も大きい文字を優先して、単語の途中で何行にも割れるより、
   * 行数の少ないほうを優先したいときに使う。
   */
  preferences?: ReadonlyArray<{
    lines: number;
    minFont: number;
    /** 2 行目以降の、行頭の条件。「軟飯 / （大）」のような、自然な切れ目だけを認める（単語の途中で割れるのを避ける） */
    nextLineStart?: RegExp;
  }>;
  /** 文字の大きさを下げる刻み（pt）。既定 0.5 */
  step?: number;
}

export interface FitResult {
  fontSize: number;
  /** 描画する行（省略したときは、最後の行の末尾が「…」） */
  lines: string[];
  /** 描画する文字列（lines をつなげたもの） */
  text: string;
  /** 文字を、省略したか（最小の大きさでも、収まらなかった） */
  truncated: boolean;
  /** 上限より小さくしたか（収めるために縮めた） */
  shrunk: boolean;
  /** 実際に使う高さ（pt） */
  height: number;
}

function linesAt(text: string, width: number, fontSize: number): string[] {
  return wrapLines(text, (width * WIDTH_SAFETY) / fontSize);
}

function capacity(height: number, fontSize: number, lineHeight: number, maxLines: number | undefined): number {
  const byHeight = Math.max(0, Math.floor((height + 1e-6) / (fontSize * lineHeight)));
  return Math.min(byHeight, maxLines ?? Infinity);
}

/** 最後の行の末尾を削って、「…」を付ける（幅に収まるまで） */
function ellipsize(line: string, widthEm: number): string {
  let chars = Array.from(line.replace(/\s+$/, ""));
  while (chars.length > 0 && textWidthEm(chars.join("")) + 1 > widthEm) chars = chars.slice(0, -1);
  return `${chars.join("")}…`;
}

export function fitText(opts: FitOptions): FitResult {
  const { text, width, height, maxFont, minFont, lineHeight, maxLines } = opts;
  const step = opts.step ?? 0.5;
  const result = (fontSize: number, lines: string[], truncated: boolean): FitResult => ({
    fontSize,
    lines,
    text: lines.join(""),
    truncated,
    shrunk: fontSize < maxFont - 1e-9,
    height: lines.length * fontSize * lineHeight,
  });

  if (text === "") return result(maxFont, [], false);

  const sizes = (from: number, to: number): number[] => {
    const list: number[] = [];
    for (let s = from; s >= to - 1e-9; s -= step) list.push(Math.round(s * 100) / 100);
    return list;
  };

  // 指定された優先順位で、先に探す（行数の少ない読みやすさを、文字の大きさより優先する）
  for (const pref of opts.preferences ?? []) {
    for (const size of sizes(maxFont, Math.max(pref.minFont, minFont))) {
      const lines = linesAt(text, width, size);
      if (lines.length > Math.min(pref.lines, capacity(height, size, lineHeight, maxLines))) continue;
      if (pref.nextLineStart && !lines.slice(1).every((l) => pref.nextLineStart!.test(l))) continue;
      return result(size, lines, false);
    }
  }

  for (const size of sizes(maxFont, minFont)) {
    const lines = linesAt(text, width, size);
    if (lines.length <= capacity(height, size, lineHeight, maxLines)) return result(size, lines, false);
  }

  // 最小の大きさでも収まらない: 入る行数までで切って、「…」を付ける
  const size = minFont;
  const cap = Math.max(1, capacity(height, size, lineHeight, maxLines));
  const all = linesAt(text, width, size);
  const kept = all.slice(0, cap);
  kept[kept.length - 1] = ellipsize(kept[kept.length - 1], (width * WIDTH_SAFETY) / size);
  return result(size, kept, true);
}
