import { describe, expect, it } from "vitest";
import { CSV_BOM } from "@/lib/csv/format";
import {
  buildCancellationFeeCsv,
  CANCELLATION_FEE_CSV_HEADER,
  cancellationFeeCsvFilename,
  formatDeadlineStatusCsvLabel,
  type CancellationFeeCsvRow,
} from "./cancellation-fee-csv";

function sampleRow(overrides: Partial<CancellationFeeCsvRow> = {}): CancellationFeeCsvRow {
  return {
    billingDate: "2026-12-25",
    periodLabel: "2026-12-25（昼から） 〜 2026-12-25（夕まで）",
    residentName: "山田 花子",
    kindLabel: "欠食",
    deadlineLabel: "締切超過（2段目）",
    feeStatusLabel: "キャンセル料あり",
    meals: 2,
    yen: 1200,
    note: "12/25 昼・夕の2食分",
    createdAt: "2026-12-24T06:30:00.000Z",
    updatedAt: "2026-12-24T08:15:30.000Z",
    updatedByName: "厨房 太郎",
    ...overrides,
  };
}

describe("cancellationFeeCsvFilename", () => {
  it("指定月のファイル名を返す", () => {
    expect(cancellationFeeCsvFilename("2026-12")).toBe("clothorder-cancellation-fees-2026-12.csv");
  });
});

describe("formatDeadlineStatusCsvLabel", () => {
  it("既知の締切区分を日本語に変換し、未知の値はそのまま返す", () => {
    expect(formatDeadlineStatusCsvLabel("normal")).toBe("締切内");
    expect(formatDeadlineStatusCsvLabel("past_first")).toBe("締切超過（1段目）");
    expect(formatDeadlineStatusCsvLabel("past_second")).toBe("締切超過（2段目）");
    expect(formatDeadlineStatusCsvLabel("custom")).toBe("custom");
  });
});

describe("buildCancellationFeeCsv", () => {
  it("先頭に UTF-8 BOM を付け、行末は CRLF にする", () => {
    const csv = buildCancellationFeeCsv("2026-12", [sampleRow()]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
    const lines = csv.slice(CSV_BOM.length).split("\r\n");
    // 末尾の CRLF のあとに空要素が 1 つ
    expect(lines).toHaveLength(3);
    expect(lines[2]).toBe("");
    expect(lines[0]).toBe(CANCELLATION_FEE_CSV_HEADER.join(","));
  });

  it("0 件のときは BOM + ヘッダ行のみを出力する", () => {
    const csv = buildCancellationFeeCsv("2026-12", []);
    expect(csv).toBe(`${CSV_BOM}${CANCELLATION_FEE_CSV_HEADER.join(",")}\r\n`);
  });

  it("数値の食数・金額（0 円含む）は先頭に ' を付けずそのまま出力し、null は空欄にする", () => {
    const csv = buildCancellationFeeCsv("2026-12", [
      sampleRow({ meals: 2, yen: 1200 }),
      sampleRow({ meals: 1, yen: 0 }),
      sampleRow({ meals: null, yen: null, note: null, updatedAt: null, updatedByName: null }),
    ]);
    const lines = csv.slice(CSV_BOM.length).split("\r\n").filter(Boolean);
    expect(lines[1]).toBe(
      "2026-12,2026-12-25,2026-12-25（昼から） 〜 2026-12-25（夕まで）,山田 花子,欠食,締切超過（2段目）,キャンセル料あり,2,1200,12/25 昼・夕の2食分,2026-12-24 15:30:00,2026-12-24 17:15:30,厨房 太郎",
    );
    expect(lines[2]).toContain(",1,0,");
    expect(lines[3]).toBe(
      "2026-12,2026-12-25,2026-12-25（昼から） 〜 2026-12-25（夕まで）,山田 花子,欠食,締切超過（2段目）,キャンセル料あり,,,,2026-12-24 15:30:00,,",
    );
  });

  it("メモ・利用者名・更新者名の数式インジェクション文字と特殊文字（カンマ・改行・引用符）を安全にエスケープする", () => {
    const csv = buildCancellationFeeCsv("2026-12", [
      sampleRow({
        residentName: "=HYPERLINK(\"http://evil.example\")",
        note: "+SUM(A1:A5), \"要注意\"\n改行あり",
        updatedByName: "@admin",
      }),
      sampleRow({
        residentName: "-負の数風",
        note: "\tタブ開始",
      }),
    ]);
    const body = csv.slice(CSV_BOM.length);
    // 引用符を含む数式セルは ' を付けて二重引用符で囲み、内部の " を "" にエスケープ
    expect(body).toContain(`"'=HYPERLINK(""http://evil.example"")",`);
    expect(body).toContain(`"'+SUM(A1:A5), ""要注意""\n改行あり"`);
    expect(body).toContain(",'@admin\r\n");
    expect(body).toContain(",'-負の数風,");
    expect(body).toContain(",'\tタブ開始,");
  });
});
