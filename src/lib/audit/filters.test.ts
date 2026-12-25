import { describe, expect, it } from "vitest";
import { auditCsvFileName, auditCsvHref, auditHref, logTimeRange, parseAuditFilters } from "./filters";

const RESIDENT = "11111111-2222-3333-4444-555555555555";

describe("parseAuditFilters", () => {
  it("何もなければ、既定（操作ログ・直近・絞り込みなし・1 ページ目）", () => {
    expect(parseAuditFilters(new URLSearchParams(""))).toEqual({
      tab: "logs",
      scope: "recent",
      from: null,
      to: null,
      category: null,
      resident: null,
      page: 1,
    });
  });

  it("URLSearchParams も、Next.js の searchParams（オブジェクト）も、同じに読む", () => {
    const q = `tab=meals&scope=archive&from=2026-09-01&to=2026-09-30&resident=${RESIDENT}&page=3`;
    const fromUrl = parseAuditFilters(new URLSearchParams(q));
    const fromObject = parseAuditFilters({
      tab: "meals",
      scope: "archive",
      from: "2026-09-01",
      to: "2026-09-30",
      resident: RESIDENT,
      page: "3",
    });
    expect(fromUrl).toEqual(fromObject);
    expect(fromUrl).toMatchObject({ tab: "meals", scope: "archive", from: "2026-09-01", to: "2026-09-30", resident: RESIDENT, page: 3 });
  });

  it("不正な値は、既定に戻す", () => {
    const f = parseAuditFilters({ tab: "x", scope: "all", from: "2026-13-45", to: "abc", category: "nope", resident: "not-a-uuid", page: "-1" });
    expect(f).toEqual({ tab: "logs", scope: "recent", from: null, to: null, category: null, resident: null, page: 1 });
  });

  it("ページは、1 以上の整数だけ。大きすぎる値は、上限にする", () => {
    expect(parseAuditFilters({ page: "0" }).page).toBe(1);
    expect(parseAuditFilters({ page: "2.5" }).page).toBe(1);
    expect(parseAuditFilters({ page: "7" }).page).toBe(7);
    expect(parseAuditFilters({ page: "999999" }).page).toBe(100_000);
    expect(parseAuditFilters({ page: "9999999" }).page).toBe(1);
  });

  it("期間が逆なら、入れ替える", () => {
    const f = parseAuditFilters({ from: "2026-10-31", to: "2026-10-01" });
    expect([f.from, f.to]).toEqual(["2026-10-01", "2026-10-31"]);
  });

  it("区分は、操作ログだけ（提供記録では、無視する）", () => {
    expect(parseAuditFilters({ category: "request" }).category).toBe("request");
    expect(parseAuditFilters({ tab: "meals", category: "request" }).category).toBeNull();
  });

  it("同じキーが複数あれば、先頭を使う", () => {
    expect(parseAuditFilters({ scope: ["archive", "recent"] }).scope).toBe("archive");
  });
});

describe("リンク", () => {
  const base = parseAuditFilters({});

  it("既定の値は、URL に出さない", () => {
    expect(auditHref(base)).toBe("/audit-logs");
    expect(auditCsvHref(base)).toBe("/audit-logs/csv");
  });

  it("絞り込みを、URL にする。ページ以外を変えると、1 ページ目に戻る", () => {
    const f = parseAuditFilters({ tab: "meals", scope: "archive", from: "2026-09-01", page: "4" });
    expect(auditHref(f, { page: 5 })).toBe("/audit-logs?tab=meals&scope=archive&from=2026-09-01&page=5");
    expect(auditHref(f, { scope: "recent" })).toBe("/audit-logs?tab=meals&from=2026-09-01");
  });

  it("CSV のリンクには、ページを入れない（全件）", () => {
    const f = parseAuditFilters({ category: "auth", page: "4" });
    expect(auditCsvHref(f)).toBe("/audit-logs/csv?category=auth");
  });
});

describe("logTimeRange", () => {
  it("日本時間の日付を、時刻の範囲にする（to は、その日の終わりまで）", () => {
    expect(logTimeRange({ from: "2026-12-01", to: "2026-12-31" })).toEqual({
      gte: "2026-11-30T15:00:00.000Z",
      lt: "2026-12-31T15:00:00.000Z",
    });
  });

  it("指定がなければ、null", () => {
    expect(logTimeRange({ from: null, to: null })).toEqual({ gte: null, lt: null });
  });
});

describe("auditCsvFileName", () => {
  const today = "2026-12-17";
  it("期間なしは、出力した日を付ける", () => {
    expect(auditCsvFileName(parseAuditFilters({}), today)).toBe("操作ログ_直近_20261217.csv");
    expect(auditCsvFileName(parseAuditFilters({ tab: "meals", scope: "archive" }), today)).toBe("提供記録_アーカイブ_20261217.csv");
  });

  it("期間ありは、その期間を付ける", () => {
    expect(auditCsvFileName(parseAuditFilters({ from: "2026-09-01", to: "2026-09-30" }), today)).toBe("操作ログ_直近_20260901-20260930.csv");
  });
});
