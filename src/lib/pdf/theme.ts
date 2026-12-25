/**
 * PDF で使う色。画面の CSS 変数（src/app/globals.css の :root）と、同じ値にしている。
 * PDF は CSS を読めないので、ここに写している（画面の色を変えたら、ここも合わせる）。
 */
export const PDF_COLORS = {
  text: "#0f172a",
  textSecondary: "#334155",
  muted: "#64748b",
  border: "#e2e8f0",
  borderStrong: "#cbd5e1",
  surface: "#ffffff",
  surfaceSubtle: "#f8fafc",
  primary: "#1d4ed8",
  /** 食札の特記（赤字） */
  cardNote: "#d00000",
  /** 表の行の薄い色（画面の .row-danger / .row-warn と同じ混色） */
  rowDanger: "#fef7f7",
  rowWarn: "#fffdf4",
} as const;

export interface PdfTone {
  fg: string;
  bg: string;
  border: string;
}

/** バッジ・バナーの色合い（画面の .badge / .banner の ok / warn / danger / info / off） */
export const PDF_TONES = {
  ok: { fg: "#15803d", bg: "#f0fdf4", border: "#bbf7d0" },
  warn: { fg: "#b45309", bg: "#fffbeb", border: "#fde68a" },
  danger: { fg: "#b91c1c", bg: "#fef2f2", border: "#fecaca" },
  info: { fg: "#0369a1", bg: "#f0f9ff", border: "#bae6fd" },
  off: { fg: "#64748b", bg: "#f8fafc", border: "#e2e8f0" },
  /** 色の指定がないバッジ（制限など） */
  plain: { fg: "#334155", bg: "#f8fafc", border: "#cbd5e1" },
} as const satisfies Record<string, PdfTone>;

export type PdfToneName = keyof typeof PDF_TONES;
