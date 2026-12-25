import { describe, expect, it } from "vitest";
import {
  CANCELLATION_FEE_STATUS_LABELS,
  billingDateOfRequest,
  currentAndPreviousBillingMonths,
  defaultBillingMonth,
  formatMeals,
  formatYearMonthJa,
  formatYen,
  isCancellationFeeStatus,
  isValidYearMonth,
  matchesBillingMonth,
  parseCancellationFeeInput,
  previousYearMonth,
  summarizeCancellationFeesByResident,
  type CancellationFeeStatus,
} from "./cancellation-fee";

describe("isCancellationFeeStatus / CANCELLATION_FEE_STATUS_LABELS", () => {
  it("有効なステータスだけを判定し、ラベルが揃っている", () => {
    expect(isCancellationFeeStatus("checking")).toBe(true);
    expect(isCancellationFeeStatus("none")).toBe(true);
    expect(isCancellationFeeStatus("incurred")).toBe(true);
    expect(isCancellationFeeStatus("")).toBe(false);
    expect(isCancellationFeeStatus("unknown")).toBe(false);
    expect(isCancellationFeeStatus(null)).toBe(false);
    expect(isCancellationFeeStatus(123)).toBe(false);

    expect(CANCELLATION_FEE_STATUS_LABELS).toEqual({
      checking: "確認中",
      none: "キャンセル料なし",
      incurred: "キャンセル料あり",
    });
  });
});

describe("parseCancellationFeeInput", () => {
  it("status が空・null・undefined なら全項目を null にクリアする", () => {
    expect(parseCancellationFeeInput({})).toEqual({
      ok: true,
      value: { status: null, meals: null, yen: null, note: null },
    });
    expect(
      parseCancellationFeeInput({ status: "", meals: "3", yen: "1,500", note: "メモ" }),
    ).toEqual({
      ok: true,
      value: { status: null, meals: null, yen: null, note: null },
    });
    expect(
      parseCancellationFeeInput({ status: "   ", meals: "invalid", yen: "invalid", note: "あ".repeat(2000) }),
    ).toEqual({
      ok: true,
      value: { status: null, meals: null, yen: null, note: null },
    });
  });

  it("不正な status は invalid_fee_status", () => {
    expect(parseCancellationFeeInput({ status: "pending" })).toEqual({
      ok: false,
      errorCode: "invalid_fee_status",
    });
  });

  it("checking / none は meals・yen を null にクリアし、note はトリムして保持する", () => {
    expect(
      parseCancellationFeeInput({
        status: "checking",
        meals: "2",
        yen: "1,200",
        note: "  業者へ確認中  ",
      }),
    ).toEqual({
      ok: true,
      value: { status: "checking", meals: null, yen: null, note: "業者へ確認中" },
    });

    expect(
      parseCancellationFeeInput({
        status: "none",
        meals: "bad",
        yen: "bad",
        note: "   ",
      }),
    ).toEqual({
      ok: true,
      value: { status: "none", meals: null, yen: null, note: null },
    });
  });

  it("incurred は meals・yen・note を任意入力として検証・正規化する", () => {
    expect(
      parseCancellationFeeInput({
        status: "incurred",
        meals: "2",
        yen: "1,200",
        note: " 締切超過のため ",
      }),
    ).toEqual({
      ok: true,
      value: { status: "incurred", meals: 2, yen: 1200, note: "締切超過のため" },
    });

    // 全角数字・全角カンマの正規化
    expect(
      parseCancellationFeeInput({
        status: "incurred",
        meals: "１０",
        yen: "１２，３４５",
        note: "",
      }),
    ).toEqual({
      ok: true,
      value: { status: "incurred", meals: 10, yen: 12345, note: null },
    });

    // 未入力（null 許容）と境界値（meals: 1..100, yen: 0..1,000,000）
    expect(parseCancellationFeeInput({ status: "incurred" })).toEqual({
      ok: true,
      value: { status: "incurred", meals: null, yen: null, note: null },
    });
    expect(parseCancellationFeeInput({ status: "incurred", meals: "1", yen: "0" })).toEqual({
      ok: true,
      value: { status: "incurred", meals: 1, yen: 0, note: null },
    });
    expect(parseCancellationFeeInput({ status: "incurred", meals: "100", yen: "1,000,000" })).toEqual({
      ok: true,
      value: { status: "incurred", meals: 100, yen: 1_000_000, note: null },
    });
  });

  it("incurred で不正な meals / yen / note を拒否する", () => {
    for (const badMeals of ["0", "-1", "101", "1.5", "2食", "abc"]) {
      expect(parseCancellationFeeInput({ status: "incurred", meals: badMeals })).toEqual({
        ok: false,
        errorCode: "invalid_fee_meals",
      });
    }

    for (const badYen of ["-1", "1000001", "1,000,001", "12.5", "100円", ","]) {
      expect(parseCancellationFeeInput({ status: "incurred", yen: badYen })).toEqual({
        ok: false,
        errorCode: "invalid_fee_yen",
      });
    }

    expect(parseCancellationFeeInput({ status: "incurred", note: "あ".repeat(1000) })).toEqual({
      ok: true,
      value: { status: "incurred", meals: null, yen: null, note: "あ".repeat(1000) },
    });
    expect(parseCancellationFeeInput({ status: "incurred", note: "あ".repeat(1001) })).toEqual({
      ok: false,
      errorCode: "invalid_fee_note",
    });
    expect(parseCancellationFeeInput({ status: "checking", note: "あ".repeat(1001) })).toEqual({
      ok: false,
      errorCode: "invalid_fee_note",
    });
  });
});

describe("請求対象月ヘルパー（JST）", () => {
  it("isValidYearMonth: YYYY-MM のみ true", () => {
    expect(isValidYearMonth("2026-01")).toBe(true);
    expect(isValidYearMonth("2026-12")).toBe(true);
    expect(isValidYearMonth("2026-00")).toBe(false);
    expect(isValidYearMonth("2026-13")).toBe(false);
    expect(isValidYearMonth("2026-1")).toBe(false);
    expect(isValidYearMonth("2026-12-01")).toBe(false);
    expect(isValidYearMonth("")).toBe(false);
  });

  it("previousYearMonth: 年またぎを含めて前月を返す", () => {
    expect(previousYearMonth("2026-12")).toBe("2026-11");
    expect(previousYearMonth("2026-02")).toBe("2026-01");
    expect(previousYearMonth("2026-01")).toBe("2025-12");
    expect(() => previousYearMonth("2026-13")).toThrow(RangeError);
  });

  it("defaultBillingMonth: JST 1〜10 日は前月、11 日以降は当月", () => {
    // 2026-12-01 00:00 JST (= 2026-11-30 15:00 UTC)
    expect(defaultBillingMonth(new Date("2026-11-30T15:00:00Z"))).toBe("2026-11");
    // 2026-01-01 00:00 JST (= 2025-12-31 15:00 UTC) -> 前年 12 月
    expect(defaultBillingMonth(new Date("2025-12-31T15:00:00Z"))).toBe("2025-12");
    // 2026-12-10 23:59 JST (= 2026-12-10 14:59 UTC) -> 10 日なので前月
    expect(defaultBillingMonth(new Date("2026-12-10T14:59:00Z"))).toBe("2026-11");
    // 2026-12-11 00:00 JST (= 2026-12-10 15:00 UTC) -> 11 日なので当月
    expect(defaultBillingMonth(new Date("2026-12-10T15:00:00Z"))).toBe("2026-12");
    // 2026-12-25 12:00 JST -> 当月
    expect(defaultBillingMonth(new Date("2026-12-25T03:00:00Z"))).toBe("2026-12");
  });

  it("currentAndPreviousBillingMonths: JST 基準の今月と先月を返す", () => {
    // 2026-01-01 00:00 JST (= 2025-12-31 15:00 UTC)
    expect(currentAndPreviousBillingMonths(new Date("2025-12-31T15:00:00Z"))).toEqual({
      current: "2026-01",
      previous: "2025-12",
    });
    expect(currentAndPreviousBillingMonths(new Date("2026-12-25T03:00:00Z"))).toEqual({
      current: "2026-12",
      previous: "2026-11",
    });
  });

  it("formatYearMonthJa: 日本語の年月表記にする", () => {
    expect(formatYearMonthJa("2026-12")).toBe("2026年12月");
    expect(formatYearMonthJa("2026-01")).toBe("2026年1月");
    expect(formatYearMonthJa("invalid")).toBe("invalid");
  });

  it("billingDateOfRequest / matchesBillingMonth: start_date -> end_date -> JST(created_at) の優先順", () => {
    const withStart = {
      start_date: "2026-12-05",
      end_date: "2026-12-06",
      created_at: "2026-11-30T10:00:00Z",
    };
    expect(billingDateOfRequest(withStart)).toBe("2026-12-05");
    expect(matchesBillingMonth(withStart, "2026-12")).toBe(true);
    expect(matchesBillingMonth(withStart, "2026-11")).toBe(false);

    // 退所・再開（start_date が null、end_date あり）
    const withEndOnly = {
      start_date: null,
      end_date: "2026-11-30",
      created_at: "2026-12-01T01:00:00Z",
    };
    expect(billingDateOfRequest(withEndOnly)).toBe("2026-11-30");
    expect(matchesBillingMonth(withEndOnly, "2026-11")).toBe(true);

    // アレルギー変更など（両方 null -> created_at を JST 日付に変換）
    // 2026-11-30T15:30:00Z は JST 2026-12-01 00:30
    const createdOnly = {
      start_date: null,
      end_date: null,
      created_at: "2026-11-30T15:30:00Z",
    };
    expect(billingDateOfRequest(createdOnly)).toBe("2026-12-01");
    expect(matchesBillingMonth(createdOnly, "2026-12")).toBe(true);
    expect(matchesBillingMonth(createdOnly, "2026-11")).toBe(false);

    // 不正な ym は false
    expect(matchesBillingMonth(withStart, "2026-13")).toBe(false);
  });
});

describe("formatYen / formatMeals / summarizeCancellationFeesByResident", () => {
  it("formatYen / formatMeals", () => {
    expect(formatYen(1200)).toBe("¥1,200");
    expect(formatYen(0)).toBe("¥0");
    expect(formatYen(1_000_000)).toBe("¥1,000,000");
    expect(formatYen(null)).toBe("未入力");

    expect(formatMeals(2)).toBe("2 食");
    expect(formatMeals(null)).toBe("—");
  });

  it("summarizeCancellationFeesByResident: incurred のみ利用者ごとに集計し氏名順（ja）で並べる", () => {
    const makeView = (
      id: string,
      residentId: string,
      residentName: string,
      status: CancellationFeeStatus | null,
      meals: number | null,
      yen: number | null,
    ) => ({
      id,
      residentName,
      request: {
        resident_id: residentId,
        cancellation_fee_status: status,
        cancellation_fee_meals: meals,
        cancellation_fee_yen: yen,
      },
    });

    const views = [
      makeView("r1", "res-w", "渡辺 花子", "incurred", 2, 1200),
      makeView("r2", "res-a", "青木 太郎", "checking", null, null),
      makeView("r3", "res-a", "青木 太郎", "incurred", 1, null),
      makeView("r4", "res-w", "渡辺 花子", "incurred", null, 0),
      makeView("r5", "res-s", "佐藤 次郎", "none", null, null),
      makeView("r6", "res-a", "青木 太郎", "incurred", 3, 2400),
      makeView("r7", "res-k", "木村 三郎", null, null, null),
    ];

    const summaries = summarizeCancellationFeesByResident(views);
    expect(summaries.map((s) => s.residentName)).toEqual(["青木 太郎", "渡辺 花子"]);

    const [aoki, watanabe] = summaries;
    expect(aoki).toMatchObject({
      residentId: "res-a",
      residentName: "青木 太郎",
      count: 2,
      totalMeals: 4,
      totalYen: 2400,
      unpricedCount: 1,
    });
    expect(aoki.items.map((x) => x.id)).toEqual(["r3", "r6"]);

    expect(watanabe).toMatchObject({
      residentId: "res-w",
      residentName: "渡辺 花子",
      count: 2,
      totalMeals: 2,
      totalYen: 1200,
      unpricedCount: 0, // 0 円は入力済みとして扱う
    });
    expect(watanabe.items.map((x) => x.id)).toEqual(["r1", "r4"]);
  });
});
