import Link from "next/link";
import { AUDIT_CATEGORY_LABELS, AUDIT_CATEGORY_OPTIONS } from "@/lib/audit/categories";
import { AUDIT_PAGE_SIZE, auditCsvHref, auditHref, type AuditFilters } from "@/lib/audit/filters";
import type { ResidentOption } from "@/lib/audit/queries";

/** タブ（操作ログ／提供記録）と、保存先の切り替え（直近 3 か月／アーカイブ） */
export function AuditTabs({ filters }: { filters: AuditFilters }) {
  return (
    <div className="row" style={{ flexWrap: "wrap", gap: "0.75rem" }}>
      <nav className="tabs" aria-label="ログの種類">
        <Link href={auditHref(filters, { tab: "logs" })} aria-current={filters.tab === "logs" ? "page" : undefined}>
          操作ログ
        </Link>
        <Link href={auditHref(filters, { tab: "meals" })} aria-current={filters.tab === "meals" ? "page" : undefined}>
          食事の提供記録
        </Link>
      </nav>
      <nav className="tabs" aria-label="保存先">
        <Link href={auditHref(filters, { scope: "recent" })} aria-current={filters.scope === "recent" ? "page" : undefined}>
          直近 3 か月
        </Link>
        <Link href={auditHref(filters, { scope: "archive" })} aria-current={filters.scope === "archive" ? "page" : undefined}>
          アーカイブ
        </Link>
      </nav>
    </div>
  );
}

/**
 * 絞り込み（期間・区分・利用者）。GET のフォームで、ブラウザだけで動く（JavaScript なし）。
 * CSV は、ここで選んだ絞り込みに合う、全件を出す（いま見えているページだけではない）。
 */
export function AuditFilterBar({ filters, residents }: { filters: AuditFilters; residents: ResidentOption[] }) {
  const cleared = auditHref(filters, { from: null, to: null, category: null, resident: null });
  const isFiltered = Boolean(filters.from || filters.to || filters.category || filters.resident);

  return (
    <div className="filter-bar">
      <form method="get" action="/audit-logs" className="row" style={{ flexWrap: "wrap", gap: "0.6rem 0.9rem" }}>
        <input type="hidden" name="tab" value={filters.tab} />
        <input type="hidden" name="scope" value={filters.scope} />

        <label className="row" style={{ gap: "0.4rem" }}>
          <span className="muted">期間</span>
          <input type="date" name="from" defaultValue={filters.from ?? ""} aria-label="期間の開始日" />
          <span aria-hidden="true">〜</span>
          <input type="date" name="to" defaultValue={filters.to ?? ""} aria-label="期間の終了日" />
        </label>

        {filters.tab === "logs" ? (
          <select name="category" defaultValue={filters.category ?? ""} aria-label="区分">
            <option value="">すべての区分</option>
            {AUDIT_CATEGORY_OPTIONS.map((c) => (
              <option key={c} value={c}>
                {AUDIT_CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        ) : null}

        <select name="resident" defaultValue={filters.resident ?? ""} aria-label="利用者">
          <option value="">すべての利用者</option>
          {residents.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
              {r.room !== null ? `（${r.room}）` : ""}
            </option>
          ))}
        </select>

        <button className="button small" type="submit">
          絞り込む
        </button>
        {isFiltered ? (
          <Link className="button secondary small" href={cleared}>
            解除
          </Link>
        ) : null}
      </form>

      {/*
        CSV は、素の <a>（download）にする。next/link は、先読みで、CSV を作らせてしまうため。
        いま見えているページではなく、絞り込みに合う全件が、出る。
      */}
      <a
        className="button secondary small"
        href={auditCsvHref(filters)}
        download
        title="いまの絞り込みに合う、全件を、CSV（Excel で開けます）でダウンロードします"
      >
        CSV でダウンロード（全件）
      </a>
    </div>
  );
}

/** 「N 件中 X〜Y 件」と、前へ・次へ */
export function AuditPager({ filters, total }: { filters: AuditFilters; total: number }) {
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const first = total === 0 ? 0 : (filters.page - 1) * AUDIT_PAGE_SIZE + 1;
  const last = Math.min(total, filters.page * AUDIT_PAGE_SIZE);

  return (
    <nav className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }} aria-label="ページ送り">
      <span className="muted">
        {total.toLocaleString("ja-JP")} 件中 {first.toLocaleString("ja-JP")}〜{last.toLocaleString("ja-JP")} 件
        （{filters.page} / {pages} ページ）
      </span>
      <span className="btn-group">
        {filters.page > 1 ? (
          <Link className="button secondary small" href={auditHref(filters, { page: filters.page - 1 })}>
            ◀ 前へ
          </Link>
        ) : null}
        {filters.page < pages ? (
          <Link className="button secondary small" href={auditHref(filters, { page: filters.page + 1 })}>
            次へ ▶
          </Link>
        ) : null}
      </span>
    </nav>
  );
}
