/**
 * CSV の整形（RFC 4180 に沿う。Excel で開く前提）。
 *
 *   ・先頭に BOM（U+FEFF）を付ける。Excel が、UTF-8 の日本語を、化けずに読む。
 *   ・改行は CRLF。
 *   ・カンマ・ダブルクォート・改行を含むセルは、ダブルクォートで囲む（中の " は "" にする）。
 *   ・CSV インジェクション対策: 文字列のセルが、数式として読まれる文字（= + - @ とタブ・CR）で始まるとき、
 *     先頭に ' を付ける（Excel などが、式として実行しない）。数値は、そのまま出す。
 */

export const CSV_BOM = "﻿";
const CRLF = "\r\n";

export type CsvCell = string | number | boolean | null | undefined;

const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTE = /[",\r\n]/;

export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";

  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return NEEDS_QUOTE.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 1 行（末尾に CRLF を付ける） */
export function csvRow(cells: readonly CsvCell[]): string {
  return cells.map(csvCell).join(",") + CRLF;
}
