import Link from "next/link";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { resolveErrorMessage, resolveSavedMessage } from "@/lib/flash-messages";
import { daysBeforeLabel } from "@/lib/dates/deadline";
import { formatJstDateTime } from "@/lib/dates/jst";
import { loadMasters, toLookup } from "@/lib/diet/queries";
import { describeRequestChange, describeRequestPayload } from "@/lib/requests/describe";
import {
  REQUEST_KIND_LABELS,
  REQUEST_STATUS_LABELS,
  deadlineStatusLabel,
  describeRequestPeriod,
} from "@/lib/requests/kinds";
import { loadRequestBefores, loadRequests } from "@/lib/requests/queries";
import { loadDeadlineSettings } from "@/lib/settings/queries";
import { termsFor } from "@/lib/terms/terms";
import { approveRequestAction, rejectRequestAction, withdrawRequestAction } from "./actions";
import { PageTitle } from "../page-title";

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; saved?: string; error?: string }>;
}) {
  const auth = await requireAuth();
  const role = auth.profile.role;
  const terms = termsFor(role);
  const canReview = hasPermission(role, "reviewRequest");
  const canSubmit = hasPermission(role, "submitRequest");

  const { tab, saved, error } = await searchParams;
  const savedMessage = resolveSavedMessage(saved)?.replace("依頼", terms.request) ?? null;
  const errorMessage = resolveErrorMessage(error);
  const showAll = tab === "all";

  const [views, pendingViews, masters, deadline] = await Promise.all([
    loadRequests(showAll ? {} : { status: "pending" }),
    showAll ? loadRequests({ status: "pending" }) : Promise.resolve(null),
    loadMasters(),
    loadDeadlineSettings(),
  ]);
  const lookup = toLookup(masters);
  const befores = await loadRequestBefores(views);

  const pendingList = pendingViews ?? views;
  const pendingCount = pendingList.length;
  const pastSecondCount = pendingList.filter((v) => v.request.deadline_status === "past_second").length;
  const pastFirstCount = pendingList.filter((v) => v.request.deadline_status === "past_first").length;
  const pastDeadlineCount = pastSecondCount + pastFirstCount;

  return (
    <div className="stack">
      <div className="page-head">
        <div className="page-head-title">
          <PageTitle tip={<>食事の形態の変更と食事停止は、介護施設の{terms.request}を厨房が承認すると反映されます。入所・退所・アレルギーの変更は、承認なしで即時反映され、厨房に通知されます。</>}>{terms.request}</PageTitle>
        </div>
        {canSubmit ? (
          <div className="page-actions">
            <Link className="button" href="/requests/new">
              {terms.request}を入力
            </Link>
          </div>
        ) : null}
      </div>

      <div className="kpi-strip">
        <div className={`kpi-card ${pendingCount > 0 ? "warn" : "ok"}`}>
          <div className="kpi-label">承認待ちの{terms.request}</div>
          <div className="kpi-value">
            {pendingCount} <span style={{ fontSize: "0.9rem", fontWeight: 600 }}>件</span>
          </div>
          <div className="kpi-sub">
            {pendingCount > 0 ? "厨房の確認が必要です" : `未処理の${terms.request}はありません`}
          </div>
        </div>

        <div className={`kpi-card ${pastSecondCount > 0 ? "danger" : pastFirstCount > 0 ? "warn" : "ok"}`}>
          <div className="kpi-label">締切超過（承認待ち）</div>
          <div className="kpi-value">
            {pastDeadlineCount} <span style={{ fontSize: "0.9rem", fontWeight: 600 }}>件</span>
          </div>
          <div className="kpi-sub num">
            {pastDeadlineCount > 0
              ? `${daysBeforeLabel(deadline.daysSecond)}超過 ${pastSecondCount} 件 ／ ${daysBeforeLabel(deadline.daysFirst)}超過 ${pastFirstCount} 件`
              : "締切を過ぎた承認待ちはありません"}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">現在の表示</div>
          <div className="kpi-value">
            {views.length} <span style={{ fontSize: "0.9rem", fontWeight: 600 }}>件</span>
          </div>
          <div className="kpi-sub">
            {showAll ? "すべて（最新 200 件まで）" : "承認待ちのみ表示中"}
          </div>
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
        <Link href="/requests" aria-current={showAll ? undefined : "page"}>
          承認待ち
          {pendingCount > 0 ? (
            <span className="count" style={{ marginLeft: "0.4rem" }}>
              {pendingCount}
            </span>
          ) : null}
        </Link>
        <Link href="/requests?tab=all" aria-current={showAll ? "page" : undefined}>
          すべて（履歴）
        </Link>
      </nav>

      {views.length === 0 ? (
        <p className="card muted" style={{ margin: 0 }}>
          {showAll ? `${terms.request}は、まだありません。` : `承認待ちの${terms.request}は、ありません。`}
        </p>
      ) : null}

      {views.map(({ request: r, residentName, createdByName, requestedByName, reviewedByName }) => {
        const lines = describeRequestPayload(r.kind, r.payload, lookup);
        const changes = describeRequestChange(r.kind, r.payload, befores.get(r.id), lookup);
        const pending = r.status === "pending";
        const isDeadline =
          pending && (r.deadline_status === "past_second" || r.deadline_status === "past_first");
        const showActionRail = pending && (canReview || canSubmit);

        const statusBadgeClass =
          r.status === "pending"
            ? "badge warn"
            : r.status === "approved"
              ? "badge ok"
              : r.status === "rejected"
                ? "badge danger"
                : "badge off";

        const cardClass = [
          "card",
          "request-card",
          isDeadline ? "is-deadline" : pending ? "is-pending" : "",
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
                <span className={statusBadgeClass}>
                  {r.auto_applied ? "自動で反映" : REQUEST_STATUS_LABELS[r.status]}
                </span>
                {r.deadline_status === "past_second" ? (
                  <span className="badge danger">{deadlineStatusLabel("past_second", deadline)}</span>
                ) : r.deadline_status === "past_first" ? (
                  <span className="badge warn">{deadlineStatusLabel("past_first", deadline)}</span>
                ) : null}
              </div>

              <div className="num" style={{ fontWeight: 600 }}>
                <span className="muted" style={{ fontWeight: 500, marginRight: "0.4rem" }}>
                  対象期間:
                </span>
                {describeRequestPeriod(r)}
              </div>

              {changes ? (
                <table className="change-table">
                  <thead>
                    <tr>
                      <th scope="col">項目</th>
                      <th scope="col">変更前</th>
                      <th scope="col" aria-hidden="true" />
                      <th scope="col">変更後</th>
                    </tr>
                  </thead>
                  <tbody>
                    {changes.map((row) => (
                      <tr key={row.label} className={row.changed ? "changed" : undefined}>
                        <th scope="row">{row.label}</th>
                        <td className="before">{row.before ?? "なし"}</td>
                        <td className="arrow" aria-hidden="true">
                          {row.changed ? "→" : ""}
                        </td>
                        <td className="after">
                          {row.after ?? "なし"}
                          {row.changed ? <span className="badge warn">変更</span> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : lines.length > 0 ? (
                <ul className="detail">
                  {lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : null}

              {r.memo ? (
                <div className="banner info" style={{ padding: "0.45rem 0.7rem", fontSize: "0.88rem" }}>
                  <strong>伝言：</strong>
                  {r.memo}
                </div>
              ) : null}

              {r.status === "rejected" && r.review_note ? (
                <div className="banner error" style={{ padding: "0.45rem 0.7rem", fontSize: "0.88rem" }}>
                  <strong>否認の理由：</strong>
                  {r.review_note}
                </div>
              ) : null}

              <div className="muted num" style={{ fontSize: "0.82rem" }}>
                {terms.request}: {createdByName ?? "—"}（{formatJstDateTime(r.created_at)}）
                {requestedByName ? ` ／ 依頼元: ${requestedByName}` : ""}
                {(r.status === "approved" && !r.auto_applied) || r.status === "rejected"
                  ? ` ／ ${REQUEST_STATUS_LABELS[r.status]}: ${reviewedByName ?? "—"}（${formatJstDateTime(r.reviewed_at)}）`
                  : ""}
                {r.auto_applied ? ` ／ 承認なしで反映（${formatJstDateTime(r.reviewed_at)}）` : ""}
                {r.status === "withdrawn"
                  ? ` ／ 取り下げ: ${formatJstDateTime(r.withdrawn_at)}${r.withdrawn_reason ? `（${r.withdrawn_reason}）` : ""}`
                  : ""}
              </div>
            </div>

            {showActionRail ? (
              <div className="actions">
                {canReview ? (
                  <>
                    <form action={approveRequestAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <button className="button" type="submit" style={{ width: "100%" }}>
                        承認する
                      </button>
                    </form>
                    <form
                      action={rejectRequestAction}
                      style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: "0.4rem", alignItems: "center" }}
                    >
                      <input type="hidden" name="id" value={r.id} />
                      <input
                        type="text"
                        name="note"
                        placeholder="否認の理由（任意）"
                        aria-label="否認の理由"
                      />
                      <button className="button danger small" type="submit">
                        否認する
                      </button>
                    </form>
                  </>
                ) : null}
                {canSubmit ? (
                  <form action={withdrawRequestAction}>
                    <input type="hidden" name="id" value={r.id} />
                    <button className="button secondary small" type="submit" style={{ width: "100%" }}>
                      取り下げる
                    </button>
                  </form>
                ) : null}
              </div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
