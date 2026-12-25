import Link from "next/link";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { resolveErrorMessage, resolveSavedMessage } from "@/lib/flash-messages";
import { ALLERGY_STATUS_LABELS } from "@/lib/diet/describe";
import { toJstDateString } from "@/lib/dates/jst";
import { loadMasters } from "@/lib/diet/queries";
import { LEFTOVER_REASON_LABELS } from "@/lib/leftovers/form";
import { loadLeftovers } from "@/lib/leftovers/queries";
import { compareByExpiry, expiryLabel, expiryStatus } from "@/lib/leftovers/status";
import { PageTitle } from "../page-title";

export default async function LeftoversPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; saved?: string; error?: string }>;
}) {
  const auth = await requireAuth();
  const canManage = hasPermission(auth.profile.role, "manageLeftovers");

  const { tab, saved, error } = await searchParams;
  const savedMessage = resolveSavedMessage(saved);
  const errorMessage = resolveErrorMessage(error);
  const history = tab === "history";
  const today = toJstDateString();

  const [views, masters] = await Promise.all([loadLeftovers({ active: !history }), loadMasters()]);
  const allergenName = new Map(masters.allergens.map((a) => [a.id, a.name]));

  const items = [...views].sort((a, b) => compareByExpiry(a.leftover, b.leftover));
  const expired = history ? 0 : items.filter((v) => expiryStatus(v.leftover.expires_on, today).status === "expired").length;
  const soon = history ? 0 : items.filter((v) => expiryStatus(v.leftover.expires_on, today).status === "soon").length;
  const totalQuantity = history ? 0 : items.reduce((sum, v) => sum + v.leftover.quantity, 0);
  const usedUpCount = history ? items.filter((v) => v.leftover.status === "used_up").length : 0;
  const discardedCount = history ? items.filter((v) => v.leftover.status !== "used_up").length : 0;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <PageTitle tip={<>欠食などで余った食事を、賞味期限・アレルゲンつきで保管します。業者の食事にアレルゲンが入っていたときに、代わりに出せます。</>}>余り</PageTitle>
        </div>
        {canManage ? (
          <Link className="button" href="/leftovers/new">
            余りを登録
          </Link>
        ) : null}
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

      {!history ? (
        <div className="kpi-strip">
          <div className="kpi-card ok">
            <div className="kpi-label">保管中</div>
            <div className="kpi-value">
              {items.length} <span style={{ fontSize: "0.95rem", fontWeight: 600 }}>件</span>
            </div>
            <div className="kpi-sub">合計 {totalQuantity} 食</div>
          </div>
          <div className={`kpi-card${soon > 0 ? " warn" : ""}`}>
            <div className="kpi-label">期限間近（7 日以内）</div>
            <div className="kpi-value">
              {soon} <span style={{ fontSize: "0.95rem", fontWeight: 600 }}>件</span>
            </div>
          </div>
          <div className={`kpi-card${expired > 0 ? " danger" : " ok"}`}>
            <div className="kpi-label">期限切れ</div>
            <div className="kpi-value">
              {expired} <span style={{ fontSize: "0.95rem", fontWeight: 600 }}>件</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="kpi-strip">
          <div className="kpi-card">
            <div className="kpi-label">履歴合計</div>
            <div className="kpi-value">
              {items.length} <span style={{ fontSize: "0.95rem", fontWeight: 600 }}>件</span>
            </div>
          </div>
          <div className="kpi-card ok">
            <div className="kpi-label">使い切り</div>
            <div className="kpi-value">
              {usedUpCount} <span style={{ fontSize: "0.95rem", fontWeight: 600 }}>件</span>
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">廃棄</div>
            <div className="kpi-value">
              {discardedCount} <span style={{ fontSize: "0.95rem", fontWeight: 600 }}>件</span>
            </div>
          </div>
        </div>
      )}

      {expired > 0 ? (
        <p className="banner error" role="alert">
          賞味期限が切れている余りが、{expired} 件あります。廃棄してください。
        </p>
      ) : null}
      {soon > 0 ? (
        <p className="banner warn" role="status">
          賞味期限が 7 日以内の余りが、{soon} 件あります。
        </p>
      ) : null}

      <nav className="tabs" aria-label="表示の切り替え">
        <Link href="/leftovers" aria-current={history ? undefined : "page"}>
          保管中
        </Link>
        <Link href="/leftovers?tab=history" aria-current={history ? "page" : undefined}>
          履歴（使い切り・廃棄）
        </Link>
      </nav>

      <div className="card">
        {items.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            {history ? "履歴は、まだありません。" : "保管中の余りは、ありません。"}
          </p>
        ) : (
          <div className="table-wrap sticky-head">
            <table className="table">
              <thead>
                <tr>
                  <th>商品名</th>
                  <th className="col-num">残り</th>
                  <th className="col-nowrap">賞味期限</th>
                  <th>アレルゲン</th>
                  <th className="col-nowrap">理由</th>
                  {history ? <th className="col-nowrap">結果</th> : null}
                </tr>
              </thead>
              <tbody>
                {items.map(({ leftover: l, allergenIds }) => {
                  const exp = expiryStatus(l.expires_on, today);
                  const rowClass = !history
                    ? exp.status === "expired"
                      ? "row-danger"
                      : exp.status === "soon"
                        ? "row-warn"
                        : undefined
                    : undefined;
                  return (
                    <tr key={l.id} className={rowClass}>
                      <td>
                        <Link className="link" href={`/leftovers/${l.id}`} style={{ fontWeight: 600 }}>
                          {l.name}
                        </Link>
                        {l.note ? (
                          <div className="muted" style={{ fontSize: "0.82rem" }}>
                            {l.note}
                          </div>
                        ) : null}
                      </td>
                      <td className="col-num">
                        <strong>{l.quantity}</strong> / {l.initial_quantity} 食
                      </td>
                      <td className="col-nowrap">
                        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
                          <span>{l.expires_on}</span>
                          {!history ? (
                            <span
                              className={
                                exp.status === "expired"
                                  ? "badge danger"
                                  : exp.status === "soon"
                                    ? "badge warn"
                                    : "badge ok"
                              }
                            >
                              {expiryLabel(l.expires_on, today)}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <div className="tags">
                          {l.allergy_status === "present" ? (
                            allergenIds.map((id) => (
                              <span className="badge danger" key={id}>
                                {allergenName.get(id) ?? "（不明）"}
                              </span>
                            ))
                          ) : (
                            <span className={l.allergy_status === "unconfirmed" ? "badge warn" : "badge off"}>
                              {ALLERGY_STATUS_LABELS[l.allergy_status]}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="col-nowrap">{LEFTOVER_REASON_LABELS[l.reason]}</td>
                      {history ? (
                        <td className="col-nowrap">
                          <span className={l.status === "used_up" ? "badge ok" : "badge off"}>
                            {l.status === "used_up" ? "使い切り" : "廃棄"}
                          </span>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
