import Link from "next/link";
import { hasPermission } from "@/lib/auth/permissions";
import { requireAuth } from "@/lib/auth/profile";
import { formatJstDateTime } from "@/lib/dates/jst";
import { resolveErrorMessage, resolveSavedMessage } from "@/lib/flash-messages";
import {
  billingDateOfRequest,
  CANCELLATION_FEE_STATUS_LABELS,
  currentAndPreviousBillingMonths,
  defaultBillingMonth,
  formatMeals,
  formatYearMonthJa,
  formatYen,
  isValidYearMonth,
  summarizeCancellationFeesByResident,
  type CancellationFeeStatus,
} from "@/lib/requests/cancellation-fee";
import {
  deadlineStatusLabel,
  describeRequestPeriod,
  REQUEST_KIND_LABELS,
} from "@/lib/requests/kinds";
import {
  countCheckingCancellationFees,
  loadCancellationFeeRequests,
  loadPendingCount,
} from "@/lib/requests/queries";
import { loadDeadlineSettings } from "@/lib/settings/queries";
import { termsFor } from "@/lib/terms/terms";
import { PageTitle } from "../../page-title";
import { RequestReviewPanel } from "../review-panel";

type StatusFilter = "incurred" | "checking" | "all";

const STATUS_FILTER_LABELS: Record<StatusFilter, string> = {
  incurred: "キャンセル料あり",
  checking: "確認中",
  all: "すべて",
};

function parseStatusFilter(raw: string | undefined): StatusFilter {
  if (raw === "checking" || raw === "all" || raw === "incurred") return raw;
  return "incurred";
}

function feeBadgeClass(status: CancellationFeeStatus): string {
  if (status === "incurred") return "badge danger";
  if (status === "checking") return "badge warn";
  return "badge off";
}

export default async function CancellationFeesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; status?: string; saved?: string; error?: string }>;
}) {
  const auth = await requireAuth();
  const role = auth.profile.role;
  const terms = termsFor(role);

  if (!hasPermission(role, "viewCancellationFees")) {
    return (
      <div className="stack">
        <h1>キャンセル料・請求確認</h1>
        <p className="banner error" role="alert">
          この画面を見る権限がありません。
        </p>
      </div>
    );
  }

  const canManageFees = hasPermission(role, "manageCancellationFees");
  const { month: rawMonth, status: rawStatus, saved, error } = await searchParams;
  const month = rawMonth && isValidYearMonth(rawMonth) ? rawMonth : defaultBillingMonth();
  const statusFilter = parseStatusFilter(rawStatus);
  const { current: currentMonth, previous: previousMonth } = currentAndPreviousBillingMonths();

  const savedMessage = resolveSavedMessage(saved)?.replace("依頼", terms.request) ?? null;
  const errorMessage = resolveErrorMessage(error);

  const [monthViews, pendingCount, checkingCount, deadline] = await Promise.all([
    loadCancellationFeeRequests({ month, status: "all" }),
    loadPendingCount(),
    countCheckingCancellationFees(),
    loadDeadlineSettings(),
  ]);

  const incurredViews = monthViews.filter((v) => v.request.cancellation_fee_status === "incurred");
  const checkingViews = monthViews.filter((v) => v.request.cancellation_fee_status === "checking");
  const residentSummaries = summarizeCancellationFeesByResident(monthViews);

  const totalIncurredCount = incurredViews.length;
  const totalIncurredMeals = residentSummaries.reduce((acc, s) => acc + s.totalMeals, 0);
  const totalIncurredYen = residentSummaries.reduce((acc, s) => acc + s.totalYen, 0);
  const totalUnpricedCount = residentSummaries.reduce((acc, s) => acc + s.unpricedCount, 0);

  const displayedViews =
    statusFilter === "all"
      ? monthViews
      : monthViews.filter((v) => v.request.cancellation_fee_status === statusFilter);

  const monthLabel = formatYearMonthJa(month);
  const currentReturnTo = `/requests/cancellation-fees?month=${month}&status=${statusFilter}`;

  return (
    <div className="stack">
      <div className="page-head">
        <div className="page-head-title">
          <PageTitle
            tip={
              <>
                月ごとのキャンセル料・追加食費の発生状況を確認する画面です。月初（1〜10 日）は前月を既定で表示します。利用者別サマリーから明細 PDF の発行や、一覧の CSV ダウンロードができます。
              </>
            }
          >
            {terms.request}・キャンセル料
          </PageTitle>
        </div>
        <div className="page-actions">
          <a
            className="button secondary small mobile-full-btn"
            href={`/requests/cancellation-fees/csv?month=${month}&status=${statusFilter}`}
          >
            CSV をダウンロード
          </a>
          {totalIncurredCount > 0 ? (
            <a
              className="button small mobile-full-btn"
              href={`/requests/cancellation-fees/pdf?month=${month}`}
              target="_blank"
              rel="noopener"
            >
              全員分の明細 PDF を発行
            </a>
          ) : (
            <button
              className="button small mobile-full-btn"
              type="button"
              disabled
              title="この月にキャンセル料ありの明細がないため発行できません"
            >
              全員分の明細 PDF を発行
            </button>
          )}
        </div>
      </div>

      {savedMessage ? (
        <p className="banner ok" role="status">
          {savedMessage}
        </p>
      ) : null}
      {errorMessage ? (
        <p className="banner error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <nav className="tabs" aria-label="表示の切り替え">
        <Link href="/requests">
          承認待ち
          {pendingCount > 0 ? (
            <span className="count" style={{ marginLeft: "0.4rem" }}>
              {pendingCount}
            </span>
          ) : null}
        </Link>
        <Link href="/requests/cancellation-fees" aria-current="page">
          キャンセル料・請求確認
          {checkingCount > 0 ? (
            <span className="count" style={{ marginLeft: "0.4rem" }}>
              {checkingCount}
            </span>
          ) : null}
        </Link>
        <Link href="/requests?tab=all">すべて（履歴）</Link>
      </nav>

      <div className="filter-bar">
        <div className="btn-group" role="group" aria-label="対象月のクイック切り替え">
          <Link
            className={`button small ${month === previousMonth ? "" : "secondary"}`}
            href={`/requests/cancellation-fees?month=${previousMonth}&status=${statusFilter}`}
          >
            先月（{formatYearMonthJa(previousMonth)}）
          </Link>
          <Link
            className={`button small ${month === currentMonth ? "" : "secondary"}`}
            href={`/requests/cancellation-fees?month=${currentMonth}&status=${statusFilter}`}
          >
            今月（{formatYearMonthJa(currentMonth)}）
          </Link>
        </div>

        <form
          key={`${month}-${statusFilter}`}
          method="get"
          action="/requests/cancellation-fees"
          className="inline-form"
        >
          <div className="field">
            <label htmlFor="cf-month">対象月</label>
            <input id="cf-month" type="month" name="month" defaultValue={month} />
          </div>
          <div className="field">
            <label htmlFor="cf-status">状態</label>
            <select id="cf-status" name="status" defaultValue={statusFilter}>
              <option value="incurred">キャンセル料あり</option>
              <option value="checking">確認中</option>
              <option value="all">すべて</option>
            </select>
          </div>
          <button className="button small mobile-full-btn" type="submit">
            表示
          </button>
        </form>
      </div>

      <div className="kpi-strip">
        <div className={`kpi-card ${totalIncurredCount > 0 ? "warn" : "ok"}`}>
          <div className="kpi-label">{monthLabel}のキャンセル料あり</div>
          <div className="kpi-value num">{formatYen(totalIncurredYen)}</div>
          <div className="kpi-sub num">
            {totalIncurredCount} 件 ／ 合計 {totalIncurredMeals} 食
            {totalUnpricedCount > 0 ? `（金額未入力 ${totalUnpricedCount} 件）` : ""}
          </div>
        </div>

        <Link
          className={`kpi-card ${checkingViews.length > 0 ? "danger" : "ok"}`}
          href={`/requests/cancellation-fees?month=${month}&status=checking`}
        >
          <div className="kpi-label">確認中（未確定・{monthLabel}）</div>
          <div className="kpi-value">
            {checkingViews.length} <span style={{ fontSize: "0.9rem", fontWeight: 600 }}>件</span>
          </div>
          <div className="kpi-sub num">
            {checkingViews.length > 0
              ? "クリックして確認中のみ表示"
              : "この月の未確定はありません"}
            {checkingCount > checkingViews.length ? `（全期間: ${checkingCount} 件）` : ""}
          </div>
        </Link>

        <div className="kpi-card">
          <div className="kpi-label">対象利用者数</div>
          <div className="kpi-value">
            {residentSummaries.length} <span style={{ fontSize: "0.9rem", fontWeight: 600 }}>名</span>
          </div>
          <div className="kpi-sub">
            {monthLabel}にキャンセル料が発生した利用者
          </div>
        </div>
      </div>

      <section className="card stack-sm" aria-labelledby="resident-summary-heading">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 id="resident-summary-heading" style={{ margin: 0 }}>
            利用者別サマリー（{monthLabel}・請求確認用）
          </h2>
          {totalUnpricedCount > 0 ? (
            <span className="badge warn">金額未入力の明細が {totalUnpricedCount} 件あります</span>
          ) : null}
        </div>

        {residentSummaries.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            {monthLabel}に「キャンセル料あり」として記録された明細はありません。
          </p>
        ) : (
          <>
            <div className="table-wrap desktop-only">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">利用者名</th>
                    <th scope="col" className="col-num">
                      件数
                    </th>
                    <th scope="col" className="col-num">
                      合計食数
                    </th>
                    <th scope="col" className="col-num">
                      合計金額（円）
                    </th>
                    <th scope="col" className="col-nowrap">
                      明細 PDF
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {residentSummaries.map((s) => (
                    <tr key={s.residentId} className={s.unpricedCount > 0 ? "row-warn" : undefined}>
                      <td>
                        <Link className="link" href={`/residents/${s.residentId}`}>
                          {s.residentName}
                        </Link>{" "}
                        様
                      </td>
                      <td className="col-num">{s.count} 件</td>
                      <td className="col-num">{s.totalMeals > 0 ? `${s.totalMeals} 食` : "—"}</td>
                      <td className="col-num">
                        <strong>{formatYen(s.totalYen)}</strong>
                        {s.unpricedCount > 0 ? (
                          <span className="badge warn" style={{ marginLeft: "0.45rem" }}>
                            金額未入力 {s.unpricedCount} 件
                          </span>
                        ) : null}
                      </td>
                      <td className="col-nowrap">
                        <a
                          className="button secondary small"
                          href={`/requests/cancellation-fees/pdf?month=${month}&residentId=${s.residentId}`}
                          target="_blank"
                          rel="noopener"
                        >
                          明細 PDF
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">合計（{residentSummaries.length} 名）</th>
                    <th className="col-num">{totalIncurredCount} 件</th>
                    <th className="col-num">{totalIncurredMeals > 0 ? `${totalIncurredMeals} 食` : "—"}</th>
                    <th className="col-num">{formatYen(totalIncurredYen)}</th>
                    <th />
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="mobile-card-list mobile-only">
              {residentSummaries.map((s) => (
                <article
                  key={s.residentId}
                  className={`mobile-card${s.unpricedCount > 0 ? " is-warn" : ""}`}
                >
                  <div className="mobile-card-head">
                    <div className="mobile-card-title">
                      <Link className="link" href={`/residents/${s.residentId}`}>
                        {s.residentName}
                      </Link>{" "}
                      様
                    </div>
                    <strong className="num">{formatYen(s.totalYen)}</strong>
                  </div>

                  <div className="mobile-card-grid">
                    <div className="mobile-card-kv">
                      <span className="muted">件数</span>
                      <span className="num">{s.count} 件</span>
                    </div>
                    <div className="mobile-card-kv">
                      <span className="muted">合計食数</span>
                      <span className="num">{s.totalMeals > 0 ? `${s.totalMeals} 食` : "—"}</span>
                    </div>
                  </div>

                  {s.unpricedCount > 0 ? (
                    <div className="mobile-card-row">
                      <span className="badge warn">未入力 {s.unpricedCount} 件</span>
                    </div>
                  ) : null}

                  <div className="mobile-card-actions">
                    <a
                      className="button secondary small mobile-full-btn"
                      href={`/requests/cancellation-fees/pdf?month=${month}&residentId=${s.residentId}`}
                      target="_blank"
                      rel="noopener"
                    >
                      明細 PDF
                    </a>
                  </div>
                </article>
              ))}

              <div className="mobile-card" style={{ background: "var(--surface-subtle)" }}>
                <div className="mobile-card-head">
                  <span className="mobile-card-title">合計（{residentSummaries.length} 名）</span>
                  <strong className="num">{formatYen(totalIncurredYen)}</strong>
                </div>
                <div className="mobile-card-meta num">
                  {totalIncurredCount} 件 ／ {totalIncurredMeals > 0 ? `${totalIncurredMeals} 食` : "—"}
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      <section className="stack" aria-labelledby="fee-details-heading">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 id="fee-details-heading" style={{ margin: 0 }}>
            明細一覧（{monthLabel}・{STATUS_FILTER_LABELS[statusFilter]}：{displayedViews.length} 件）
          </h2>
        </div>

        {displayedViews.length === 0 ? (
          <p className="card muted" style={{ margin: 0 }}>
            {monthLabel}の「{STATUS_FILTER_LABELS[statusFilter]}」に該当する明細はありません。
          </p>
        ) : (
          displayedViews.map(
            ({ request: r, residentName, createdByName, requestedByName, cancellationFeeUpdatedByName }) => {
              const feeStatus = r.cancellation_fee_status;
              const billingDate = billingDateOfRequest(r);
              const cardClass = [
                "card",
                "request-card",
                feeStatus === "incurred" ? "is-deadline" : feeStatus === "checking" ? "is-pending" : "",
              ]
                .filter(Boolean)
                .join(" ");

              return (
                <article className={cardClass} key={r.id}>
                  <div className="request-card-body">
                    <div className="head">
                      <span className="badge info">{REQUEST_KIND_LABELS[r.kind]}</span>
                      <strong style={{ fontSize: "1.02rem" }}>
                        <Link className="link" href={`/residents/${r.resident_id}`}>
                          {residentName}
                        </Link>{" "}
                        様
                      </strong>
                      {feeStatus ? (
                        <span className={feeBadgeClass(feeStatus)}>
                          {CANCELLATION_FEE_STATUS_LABELS[feeStatus]}
                        </span>
                      ) : null}
                      {r.deadline_status === "past_second" ? (
                        <span className="badge danger">{deadlineStatusLabel("past_second", deadline)}</span>
                      ) : r.deadline_status === "past_first" ? (
                        <span className="badge warn">{deadlineStatusLabel("past_first", deadline)}</span>
                      ) : null}
                    </div>

                    <div className="num" style={{ fontWeight: 600 }}>
                      <span className="muted" style={{ fontWeight: 500, marginRight: "0.4rem" }}>
                        対象日:
                      </span>
                      {billingDate}
                      <span className="muted" style={{ fontWeight: 500, margin: "0 0.4rem 0 0.85rem" }}>
                        期間:
                      </span>
                      {describeRequestPeriod(r)}
                    </div>

                    {feeStatus ? (
                      <div
                        className={`fee-summary-box ${
                          feeStatus === "incurred"
                            ? "is-incurred"
                            : feeStatus === "checking"
                              ? "is-checking"
                              : ""
                        }`}
                      >
                        <div className="fee-summary-head num">
                          <strong>{CANCELLATION_FEE_STATUS_LABELS[feeStatus]}</strong>
                          {feeStatus === "incurred" ? (
                            <>
                              <span>対象食数: {formatMeals(r.cancellation_fee_meals)}</span>
                              <span>金額: {formatYen(r.cancellation_fee_yen)}</span>
                            </>
                          ) : null}
                        </div>
                        {r.cancellation_fee_note ? (
                          <div className="fee-summary-note">メモ：{r.cancellation_fee_note}</div>
                        ) : null}
                      </div>
                    ) : null}

                    {r.memo ? (
                      <div className="banner info" style={{ padding: "0.45rem 0.7rem", fontSize: "0.88rem" }}>
                        <strong>伝言：</strong>
                        {r.memo}
                      </div>
                    ) : null}

                    <div className="muted num" style={{ fontSize: "0.82rem" }}>
                      {terms.request}: {createdByName ?? "—"}（{formatJstDateTime(r.created_at)}）
                      {requestedByName ? ` ／ 依頼元: ${requestedByName}` : ""}
                      {r.cancellation_fee_updated_at
                        ? ` ／ 更新: ${formatJstDateTime(r.cancellation_fee_updated_at)}（${cancellationFeeUpdatedByName ?? "自動設定"}）`
                        : ""}
                    </div>

                    {canManageFees ? (
                      <RequestReviewPanel
                        key={`${r.id}-${r.cancellation_fee_updated_at ?? ""}`}
                        mode="edit"
                        requestId={r.id}
                        initialStatus={r.cancellation_fee_status}
                        initialMeals={r.cancellation_fee_meals}
                        initialYen={r.cancellation_fee_yen}
                        initialNote={r.cancellation_fee_note}
                        returnTo={currentReturnTo}
                      />
                    ) : null}
                  </div>
                </article>
              );
            },
          )
        )}
      </section>
    </div>
  );
}
