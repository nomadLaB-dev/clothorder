import { describe, expect, it } from "vitest";
import { CSV_BOM, csvCell, csvRow } from "./format";

describe("csvCell", () => {
  it("ふつうの文字列は、そのまま", () => {
    expect(csvCell("軟飯")).toBe("軟飯");
    expect(csvCell("2026-12-17 09:30:00")).toBe("2026-12-17 09:30:00");
  });

  it("空（null・undefined）は、空欄", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell("")).toBe("");
  });

  it("数値・真偽値", () => {
    expect(csvCell(150)).toBe("150");
    expect(csvCell(155.5)).toBe("155.5");
    expect(csvCell(-3)).toBe("-3"); // 数値は、無害化しない（先頭の - は、負の数）
    expect(csvCell(Number.NaN)).toBe("");
    expect(csvCell(true)).toBe("TRUE");
    expect(csvCell(false)).toBe("FALSE");
  });

  it("カンマ・改行・ダブルクォートを含むセルは、囲む", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell("1行目\n2行目")).toBe('"1行目\n2行目"');
    expect(csvCell("1行目\r\n2行目")).toBe('"1行目\r\n2行目"');
    expect(csvCell('彼は"はい"と言った')).toBe('"彼は""はい""と言った"');
  });

  it("【CSV インジェクション】数式として読まれる文字で始まる文字列は、先頭に ' を付ける", () => {
    expect(csvCell("=SUM(A1:A9)")).toBe("'=SUM(A1:A9)");
    expect(csvCell("+81-3-0000-0000")).toBe("'+81-3-0000-0000");
    expect(csvCell("-1+1")).toBe("'-1+1");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("\t=1+1")).toBe("'\t=1+1");
    expect(csvCell("\r=1+1")).toBe("\"'\r=1+1\""); // CR を含むので、囲まれる
  });

  it("無害化と、囲みが、重なっても、正しい", () => {
    expect(csvCell('=HYPERLINK("http://example.test","x")')).toBe('"\'=HYPERLINK(""http://example.test"",""x"")"');
  });

  it("途中に = があるだけなら、変えない", () => {
    expect(csvCell("a=b")).toBe("a=b");
    expect(csvCell("2026-12-17")).toBe("2026-12-17");
  });

  it("JSON 文字列（変更前・変更後の列）は、囲まれ、中の " + '"' + " は二重になる", () => {
    expect(csvCell('{"room":101}')).toBe('"{""room"":101}"');
  });
});

describe("csvRow", () => {
  it("カンマで区切り、CRLF で終わる", () => {
    expect(csvRow(["日時", "ユーザー", 3, null])).toBe("日時,ユーザー,3,\r\n");
  });

  it("BOM は、先頭に 1 回だけ付ける（行には付かない）", () => {
    expect(CSV_BOM).toBe("﻿");
    expect(csvRow(["a"]).startsWith(CSV_BOM)).toBe(false);
  });
});
