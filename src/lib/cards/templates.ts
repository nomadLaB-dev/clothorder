/**
 * 食札の印刷レイアウト（A4 の用紙に、何枚、どの大きさで、並べるか）。
 * 既定のプリセットは A4 の 1/8（105 × 74.25 mm）。
 * 長さの単位は、すべて mm。
 */
export interface CardTemplate {
  id: string;
  label: string;
  /** 札 1 枚の大きさ（横長） */
  cardWidth: number;
  cardHeight: number;
  /** 用紙 1 枚に並べる、列数・行数 */
  cols: number;
  rows: number;
}

export const PAPER = { width: 210, height: 297 } as const;

export const TEMPLATES: readonly CardTemplate[] = [
  // A4 の 1/8（既定）: 105 × 74.25 mm を、2 列 × 4 行
  { id: "a4-eighth", label: "A4 の 1/8（105 × 74 mm、8 枚）", cardWidth: 105, cardHeight: 74.25, cols: 2, rows: 4 },
  // 45 × 60 mm（スタンド用サイズ）: 60 × 45 mm を、3 列 × 6 行
  { id: "tag-45x60", label: "45 × 60 mm（18 枚）", cardWidth: 60, cardHeight: 45, cols: 3, rows: 6 },
];

export const DEFAULT_TEMPLATE_ID = "a4-eighth";

export function findTemplate(id: unknown): CardTemplate {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES.find((t) => t.id === DEFAULT_TEMPLATE_ID)!;
}

export function perSheet(t: CardTemplate): number {
  return t.cols * t.rows;
}

/** 用紙の、上と左の余白（札の並びを、用紙の中央に寄せる） */
export function sheetMargins(t: CardTemplate): { x: number; y: number } {
  return {
    x: Math.max(0, (PAPER.width - t.cols * t.cardWidth) / 2),
    y: Math.max(0, (PAPER.height - t.rows * t.cardHeight) / 2),
  };
}

/** 札を、用紙 1 枚ぶんずつに、分ける */
export function paginate<T>(items: readonly T[], t: CardTemplate): T[][] {
  const size = perSheet(t);
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) pages.push(items.slice(i, i + size));
  return pages;
}

/** 倍率の基準にする札の大きさ（A4 の 1/8） */
const BASE_CARD = { width: 105, height: 74.25 } as const;

/**
 * 札の大きさに合わせた、文字の大きさの倍率（A4 の 1/8 = 1）。
 * 高さと幅の、小さいほうの比に合わせる（どちらかが狭い札で、はみ出さないように）。
 */
export function fontScale(t: CardTemplate): number {
  const ratio = Math.min(t.cardHeight / BASE_CARD.height, t.cardWidth / BASE_CARD.width);
  return Math.round(ratio * 100) / 100;
}

export type CardLayout = "three" | "two";
export const LAYOUT_LABELS: Record<CardLayout, string> = {
  three: "主食・副食・汁物（3 分割）",
  two: "主食・副食（2 分割）",
};

export function findLayout(value: unknown): CardLayout {
  return value === "two" ? "two" : "three";
}
