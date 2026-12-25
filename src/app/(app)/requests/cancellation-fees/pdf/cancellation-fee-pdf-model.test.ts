import { describe, expect, it } from "vitest";
import { renderCancellationFeePdf } from "./cancellation-fee-pdf-document";
import {
  billingStatementPdfFilename,
  buildBillingStatementPages,
  formatIssuedDateJa,
  resolveIssuerName,
  type BillingStatementRequestInput,
} from "./cancellation-fee-pdf-model";

const RES_A = "11111111-1111-4111-8111-111111111111";
const RES_B = "22222222-2222-4222-8222-222222222222";
const RES_C = "33333333-3333-4333-8333-333333333333";

function req(overrides: Partial<BillingStatementRequestInput> = {}): BillingStatementRequestInput {
  return {
    id: "req-1",
    resident_id: RES_A,
    kind: "cancellation",
    start_date: "2026-12-10",
    start_meal: "hiru",
    end_date: "2026-12-10",
    end_meal: "yoru",
    created_at: "2026-12-09T06:00:00.000Z",
    cancellation_fee_status: "incurred",
    cancellation_fee_meals: 2,
    cancellation_fee_yen: 1200,
    cancellation_fee_note: "昼・夕の2食分",
    ...overrides,
  };
}

describe("billingStatementPdfFilename", () => {
  it("全員分は月のみ、利用者指定時は利用者名付きでファイル名を作る", () => {
    expect(billingStatementPdfFilename("2026-12")).toBe("追加食費明細-2026-12.pdf");
    expect(billingStatementPdfFilename("2026-12", null)).toBe("追加食費明細-2026-12.pdf");
    expect(billingStatementPdfFilename("2026-12", "山田 花子")).toBe("追加食費明細-2026-12-山田 花子.pdf");
    expect(billingStatementPdfFilename("2026-12", "  ")).toBe("追加食費明細-2026-12.pdf");
  });

  it("パス区切りや禁止文字をファイル名から除く", () => {
    expect(billingStatementPdfFilename("2026-12", "../山田/花子:test")).toBe("追加食費明細-2026-12-..山田花子test.pdf");
  });
});

describe("resolveIssuerName & formatIssuedDateJa", () => {
  it("facility_name → name → kitchen_name → ClothOrder の順で発行元名を解決する", () => {
    expect(resolveIssuerName({ facility_name: "さくらホーム", name: "法人A", kitchen_name: "第一厨房" })).toBe(
      "さくらホーム",
    );
    expect(resolveIssuerName({ facility_name: " ", name: "法人A", kitchen_name: "第一厨房" })).toBe("法人A");
    expect(resolveIssuerName({ facility_name: null, name: "", kitchen_name: "第一厨房" })).toBe("第一厨房");
    expect(resolveIssuerName(null)).toBe("ClothOrder");
  });

  it("発行日を和文日付に整形する", () => {
    expect(formatIssuedDateJa("2026-12-05")).toBe("2026年12月5日");
    expect(formatIssuedDateJa("2026-01-25")).toBe("2026年1月25日");
  });
});

describe("buildBillingStatementPages", () => {
  const residentNames = new Map<string, string>([
    [RES_A, "山田 花子"],
    [RES_B, "佐藤 太郎"],
    [RES_C, "鈴木 次郎"],
  ]);

  it("単一利用者の明細ページを作り、対象日昇順で並べる", () => {
    const pages = buildBillingStatementPages({
      month: "2026-12",
      issuedDate: "2026-12-25",
      issuerName: "さくらホーム",
      residentNames,
      residentId: RES_A,
      requests: [
        req({
          id: "req-late",
          resident_id: RES_A,
          start_date: "2026-12-20",
          end_date: "2026-12-20",
          cancellation_fee_meals: 1,
          cancellation_fee_yen: 600,
          cancellation_fee_note: "昼のみ",
        }),
        req({
          id: "req-early",
          resident_id: RES_A,
          start_date: "2026-12-05",
          end_date: "2026-12-05",
          cancellation_fee_meals: 2,
          cancellation_fee_yen: 1200,
          cancellation_fee_note: "昼・夕",
        }),
        // 別利用者・別月・checking は除外
        req({ id: "req-other-res", resident_id: RES_B, start_date: "2026-12-10" }),
        req({ id: "req-other-month", resident_id: RES_A, start_date: "2026-11-30", end_date: "2026-11-30" }),
        req({ id: "req-checking", resident_id: RES_A, cancellation_fee_status: "checking", cancellation_fee_meals: null, cancellation_fee_yen: null }),
      ],
    });

    expect(pages).toHaveLength(1);
    const page = pages[0];
    expect(page.residentId).toBe(RES_A);
    expect(page.residentName).toBe("山田 花子");
    expect(page.month).toBe("2026-12");
    expect(page.monthLabel).toBe("2026年12月分");
    expect(page.issuedDateLabel).toBe("2026年12月25日");
    expect(page.issuerName).toBe("さくらホーム");
    expect(page.totalCount).toBe(2);
    expect(page.totalMeals).toBe(3);
    expect(page.totalYen).toBe(1800);
    expect(page.unpricedCount).toBe(0);
    expect(page.items.map((i) => i.billingDate)).toEqual(["2026-12-05", "2026-12-20"]);
    expect(page.items[0]).toMatchObject({
      billingDate: "2026-12-05",
      kindLabel: "欠食",
      mealsLabel: "2 食",
      yenLabel: "¥1,200",
      yen: 1200,
      note: "昼・夕",
    });
  });

  it("複数利用者を氏名順（ja）に並べ、各利用者のページを作る", () => {
    const pages = buildBillingStatementPages({
      month: "2026-12",
      issuedDate: "2026-12-25",
      issuerName: "さくらホーム",
      residentNames,
      requests: [
        req({ id: "r1", resident_id: RES_A, cancellation_fee_yen: 1000, cancellation_fee_meals: 1 }),
        req({ id: "r2", resident_id: RES_B, cancellation_fee_yen: 2000, cancellation_fee_meals: 2 }),
        req({
          id: "r3",
          resident_id: RES_C,
          kind: "discharge",
          start_date: null,
          start_meal: null,
          end_date: "2026-12-15",
          end_meal: "asa",
          cancellation_fee_yen: 500,
          cancellation_fee_meals: 1,
        }),
      ],
    });

    expect(pages.map((p) => p.residentName)).toEqual(["佐藤 太郎", "山田 花子", "鈴木 次郎"].sort((a, b) => a.localeCompare(b, "ja")));
    const suzuki = pages.find((p) => p.residentId === RES_C);
    expect(suzuki?.items[0].billingDate).toBe("2026-12-15");
    expect(suzuki?.items[0].kindLabel).toBe("退所");
    expect(suzuki?.items[0].periodLabel).toBe("2026-12-15（朝まで）");
  });

  it("金額未入力（yen === null）の明細を unpricedCount に数え、yenLabel を「未入力」にする", () => {
    const pages = buildBillingStatementPages({
      month: "2026-12",
      issuedDate: "2026-12-25",
      issuerName: "さくらホーム",
      residentNames,
      requests: [
        req({ id: "r1", resident_id: RES_A, start_date: "2026-12-03", cancellation_fee_meals: 2, cancellation_fee_yen: 1500 }),
        req({
          id: "r2",
          resident_id: RES_A,
          start_date: "2026-12-12",
          cancellation_fee_meals: null,
          cancellation_fee_yen: null,
          cancellation_fee_note: null,
        }),
        req({
          id: "r3",
          resident_id: RES_A,
          start_date: "2026-12-18",
          cancellation_fee_meals: 1,
          cancellation_fee_yen: 0,
          cancellation_fee_note: "0円扱い",
        }),
      ],
    });

    expect(pages).toHaveLength(1);
    const page = pages[0];
    expect(page.totalCount).toBe(3);
    expect(page.totalMeals).toBe(3);
    expect(page.totalYen).toBe(1500);
    expect(page.unpricedCount).toBe(1);
    expect(page.items[1]).toMatchObject({
      mealsLabel: "—",
      yenLabel: "未入力",
      yen: null,
      note: null,
    });
    expect(page.items[2]).toMatchObject({
      mealsLabel: "1 食",
      yenLabel: "¥0",
      yen: 0,
    });
  });

  it("対象月に incurred が 0 件のときは空配列を返す", () => {
    const pages = buildBillingStatementPages({
      month: "2026-12",
      issuedDate: "2026-12-25",
      issuerName: "さくらホーム",
      residentNames,
      requests: [
        req({ id: "r1", cancellation_fee_status: "none", cancellation_fee_meals: null, cancellation_fee_yen: null }),
        req({ id: "r2", cancellation_fee_status: "checking", cancellation_fee_meals: null, cancellation_fee_yen: null }),
        req({ id: "r3", start_date: "2026-11-20", end_date: "2026-11-20" }),
      ],
    });

    expect(pages).toEqual([]);
  });

  it("複数利用者のページから有効な PDF バイト列を生成できる", async () => {
    const pages = buildBillingStatementPages({
      month: "2026-12",
      issuedDate: "2026-12-25",
      issuerName: "さくらホーム",
      residentNames,
      requests: [
        req({ id: "r1", resident_id: RES_A, cancellation_fee_yen: 1200, cancellation_fee_meals: 2 }),
        req({
          id: "r2",
          resident_id: RES_B,
          cancellation_fee_yen: null,
          cancellation_fee_meals: null,
          cancellation_fee_note: "長文メモの折り返し確認テスト。".repeat(10),
        }),
      ],
    });

    const pdf = await renderCancellationFeePdf(pages);
    expect(Buffer.from(pdf).subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(5_000);
  }, 30_000);
});
