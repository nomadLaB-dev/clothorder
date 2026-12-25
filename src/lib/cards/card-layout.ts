import type { CardContent } from "./content";
import { fitText, type FitResult } from "./text-fit";
import { fontScale, type CardLayout, type CardTemplate } from "./templates";

/**
 * 食札 1 枚の中の、配置（氏名・3 分割のセル・特記・食具）と、文字の大きさを決める（純関数）。
 * PDF の描画と、印刷前の警告（特記が省略される札）の、両方が使う。同じ計算なので、食い違わない。
 *
 * 並びは、これまでの札と同じ: 上から、氏名 → 主食・副食・汁物のセル → 特記（赤字）→ 食具。
 * 札の中の空いている場所を使って、文字を大きくする。
 *  - 氏名・セルの文字・食具は、枠に収まる範囲で、大きくする（これまでより、かなり大きい）。
 *  - セルは、いちばん場所をとる。特記が長いときも、セルの高さを、札の 4 割以上は残す
 *    （特記が、セルを押しつぶさない）。
 *  - 特記は、枠に収まるように縮め、最小の大きさでも収まらなければ「…」で省略する。
 * 長さの単位は、すべて pt。
 */

/** 主食名の「軟飯（大）」を、「軟飯 / （大）」のように分けてよい、自然な切れ目（2 行目が、開き括弧で始まる） */
const OPENING_BRACKET = /^[（(「【［]/;

const PT_PER_MM = 72 / 25.4;
const mm = (v: number) => v * PT_PER_MM;

/** 文字の大きさ・余白の基準値（A4 の 1/8 = 倍率 1 のとき。倍率で、比例して変える） */
const BASE = {
  /** 札の内側の余白・要素どうしの間隔（mm） */
  padMm: 3,
  gapMm: 1.8,
  cellGapMm: 1.5,
  cellPadMm: 1.2,
  cellBorderMm: 0.4,
  /** 文字の大きさ（pt） */
  nameFont: 22,
  titleFont: 11,
  labelFont: 30,
  noteFont: 13,
  utensilsFont: 13,
} as const;

/** どの文字も、これより小さくしない（印刷して読める下限。pt） */
const ABSOLUTE_MIN_FONT = 5.5;

/** セルに、最低限残す高さ（札の内側の高さに対する割合） */
const CELLS_MIN_RATIO = 0.4;

export interface FittedBlock {
  fit: FitResult;
  /** 場所の高さ（pt） */
  boxHeight: number;
}

export interface CardCellLayout {
  /** 「主食」など */
  title: string;
  color: string;
  label: FitResult;
}

export interface CardLayoutResult {
  scale: number;
  /** 札の内側（余白を除いた）の幅・高さ、余白、要素の間隔 */
  pad: number;
  width: number;
  height: number;
  gap: number;
  name: FittedBlock;
  /** 特記。ないときは null */
  note: FittedBlock | null;
  /** 食具。ないときは null */
  utensils: FittedBlock | null;
  cells: CardCellLayout[];
  cellsHeight: number;
  cellWidth: number;
  cellGap: number;
  cellPad: number;
  cellBorder: number;
  titleFont: number;
  titleBoxHeight: number;
  /** 文字を、省略した箇所（印刷前の警告に使う）。省略がなければ空 */
  truncated: string[];
  /** 特記が、収めるために縮められたか */
  noteShrunk: boolean;
}

function minFont(base: number, scale: number, ratio: number): number {
  return Math.max(ABSOLUTE_MIN_FONT, base * scale * ratio);
}

export function layoutCard(content: CardContent, layout: CardLayout, template: CardTemplate): CardLayoutResult {
  const scale = fontScale(template);
  const pad = mm(BASE.padMm * scale);
  const gap = mm(BASE.gapMm * scale);
  const width = mm(template.cardWidth) - 2 * pad;
  const height = mm(template.cardHeight) - 2 * pad;
  const truncated: string[] = [];

  // 氏名: 1 行。長い名前は、縮める。場所の高さは、札によらず同じ（セルの位置が、そろう）
  const nameLineHeight = 1.2;
  const nameBox = BASE.nameFont * scale * nameLineHeight;
  const name = fitText({
    text: `${content.name} 様`,
    width,
    height: nameBox,
    maxFont: BASE.nameFont * scale,
    minFont: minFont(BASE.nameFont, scale, 0.5),
    lineHeight: nameLineHeight,
    maxLines: 1,
  });
  if (name.truncated) truncated.push("氏名");

  // 食具: 最大 2 行
  const utensilsLineHeight = 1.25;
  const utensilsText = content.utensils.length > 0 ? `食具：${content.utensils.join("・")}` : "";
  const utensils = utensilsText
    ? fitText({
        text: utensilsText,
        width,
        height: 2 * BASE.utensilsFont * scale * utensilsLineHeight,
        maxFont: BASE.utensilsFont * scale,
        minFont: minFont(BASE.utensilsFont, scale, 0.55),
        lineHeight: utensilsLineHeight,
        maxLines: 2,
      })
    : null;
  if (utensils?.truncated) truncated.push("食具");

  // 特記: セルの最低の高さを残した、残りの場所に収める
  const gaps = 1 + (content.note ? 1 : 0) + (utensils ? 1 : 0); // 要素どうしの間隔の数
  const fixedHeight = nameBox + (utensils?.height ?? 0) + gaps * gap;
  const noteBudget = Math.max(0, height - fixedHeight - height * CELLS_MIN_RATIO);
  const noteLineHeight = 1.25;
  const note = content.note
    ? fitText({
        text: content.note,
        width,
        height: noteBudget,
        maxFont: BASE.noteFont * scale,
        minFont: minFont(BASE.noteFont, scale, 0.45),
        lineHeight: noteLineHeight,
      })
    : null;
  if (note?.truncated) truncated.push("特記");

  // セル: 残りの高さ全部。文字は、枠に収まる最大の大きさ（1 行で収まるなら、1 行）
  const cellsHeight = height - nameBox - (note?.height ?? 0) - (utensils?.height ?? 0) - gaps * gap;
  const defs =
    layout === "three"
      ? [
          { title: "主食", ...content.staple },
          { title: "副食", ...content.side },
          { title: "汁物", ...content.soup },
        ]
      : [
          { title: "主食", ...content.staple },
          { title: "副食", ...content.side },
        ];
  const cellGap = mm(BASE.cellGapMm * scale);
  const cellPad = mm(BASE.cellPadMm * scale);
  const cellBorder = mm(BASE.cellBorderMm);
  const cellWidth = (width - cellGap * (defs.length - 1)) / defs.length;
  const innerWidth = cellWidth - 2 * (cellPad + cellBorder);
  const titleFont = BASE.titleFont * scale;
  const titleBoxHeight = titleFont * 1.2 + mm(1 * scale);
  const labelHeight = Math.max(0, cellsHeight - 2 * (cellPad + cellBorder) - titleBoxHeight);
  const cells = defs.map((d) => {
    const label = fitText({
      text: d.label,
      width: innerWidth,
      height: labelHeight,
      maxFont: BASE.labelFont * scale,
      minFont: minFont(BASE.labelFont, scale, 0.3),
      lineHeight: 1.15,
      maxLines: 3,
      // 読みやすさの優先順: 1 行で大きい（18pt 以上）→ 括弧の前で 2 行（20pt 以上）→ 1 行で小さい（11pt 以上）。
      // どれも無理なら、収まる中で、いちばん大きい文字（最大 3 行）。単語の途中で、何行にも割れるのを避ける
      preferences: [
        { lines: 1, minFont: Math.max(ABSOLUTE_MIN_FONT, 18 * scale) },
        { lines: 2, minFont: Math.max(ABSOLUTE_MIN_FONT, 20 * scale), nextLineStart: OPENING_BRACKET },
        { lines: 1, minFont: Math.max(ABSOLUTE_MIN_FONT, 11 * scale) },
      ],
    });
    if (label.truncated) truncated.push(d.title);
    return { title: d.title, color: d.color, label };
  });

  return {
    scale,
    pad,
    width,
    height,
    gap,
    name: { fit: name, boxHeight: nameBox },
    note: note ? { fit: note, boxHeight: note.height } : null,
    utensils: utensils ? { fit: utensils, boxHeight: utensils.height } : null,
    cells,
    cellsHeight,
    cellWidth,
    cellGap,
    cellPad,
    cellBorder,
    titleFont,
    titleBoxHeight,
    truncated,
    noteShrunk: Boolean(note?.shrunk && !note.truncated),
  };
}
