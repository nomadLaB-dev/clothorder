import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { ALLERGY_STATUS_LABELS } from "@/lib/diet/describe";
import { formatJstDateTime, toJstDateString } from "@/lib/dates/jst";
import { buildAllergenOptions } from "@/lib/diet/options";
import { loadMasters } from "@/lib/diet/queries";
import { groupCandidates } from "@/lib/leftovers/eligibility";
import { LEFTOVER_REASON_LABELS } from "@/lib/leftovers/form";
import { loadLeftoverDetail } from "@/lib/leftovers/queries";
import { expiryLabel, expiryStatus } from "@/lib/leftovers/status";
import { discardLeftoverAction, updateLeftoverAction } from "../actions";
import { LeftoverForm } from "../leftover-form";
import { UseLeftoverForm } from "./use-form";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function LeftoverDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth();
  const canManage = hasPermission(auth.profile.role, "manageLeftovers");

  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const [detail, masters] = await Promise.all([loadLeftoverDetail(id), loadMasters()]);
  if (!detail) notFound();

  const { leftover: l, allergenIds, uses, candidates, residents } = detail;
  const today = toJstDateString();
  const active = l.status === "active";
  const exp = expiryStatus(l.expires_on, today);
  const allergenName = new Map(masters.allergens.map((a) => [a.id, a.name]));
  const group = groupCandidates(candidates, residents);
  const label = (r: { name: string; room: number | null }) => `${r.room ? `${r.room} ` : ""}${r.name}`;

  const mainContent = (
    <div className="stack">
      <section className="card stack">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            flexWrap: "wrap",
          }}
        >
          <div className="tags">
            {active ? (
              <span className="badge ok">保管中</span>
            ) : (
              <span className="badge off">{l.status === "used_up" ? "使い切り" : "廃棄済み"}</span>
            )}
            {active ? (
              <span
                className={
                  exp.status === "expired" ? "badge danger" : exp.status === "soon" ? "badge warn" : "badge ok"
                }
              >
                {expiryLabel(l.expires_on, today)}
              </span>
            ) : null}
          </div>
          <div style={{ fontSize: "1.1rem", fontVariantNumeric: "tabular-nums" }}>
            残り <strong style={{ fontSize: "1.35rem" }}>{l.quantity}</strong> / {l.initial_quantity} 食
          </div>
        </div>

        <dl className="facts">
          <dt>賞味期限</dt>
          <dd>{l.expires_on}</dd>
          <dt>アレルゲン</dt>
          <dd>
            <div className="tags">
              {l.allergy_status === "present" ? (
                allergenIds.map((aid) => (
                  <span className="badge danger" key={aid}>
                    {allergenName.get(aid) ?? "（不明）"}
                  </span>
                ))
              ) : (
                <span className={l.allergy_status === "unconfirmed" ? "badge warn" : "badge off"}>
                  {ALLERGY_STATUS_LABELS[l.allergy_status]}
                </span>
              )}
            </div>
          </dd>
          <dt>余った理由</dt>
          <dd>{LEFTOVER_REASON_LABELS[l.reason]}</dd>
          {l.note ? (
            <>
              <dt>備考</dt>
              <dd>{l.note}</dd>
            </>
          ) : null}
          <dt>登録</dt>
          <dd>
            {detail.createdByName ?? "—"}（{formatJstDateTime(l.created_at)}）
          </dd>
          {!active ? (
            <>
              <dt>{l.status === "used_up" ? "使い切り" : "廃棄"}</dt>
              <dd>
                {detail.closedByName ?? "—"}（{formatJstDateTime(l.closed_at)}）
                {l.close_note ? ` ／ ${l.close_note}` : ""}
              </dd>
            </>
          ) : null}
        </dl>
      </section>

      {active ? (
        <section className="card stack">
          <div>
            <h2>食べられる人</h2>
            <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
              この余りのアレルゲンと、利用者のアレルギーを照らして、出せる人を表示します（今日、入所中の人）。形態（きざみ・ミキサー）は、見ていません。
            </p>
          </div>

          {group.leftoverUnconfirmed ? (
            <p className="banner error" role="alert" style={{ margin: 0 }}>
              この余りのアレルゲンが<strong>未確認</strong>です。誰にも使えません。先に、アレルゲンを確認して、「変更する」から登録してください。
            </p>
          ) : (
            <div className="stack">
              <div>
                <h3 style={{ fontSize: "0.92rem", margin: "0 0 0.45rem" }}>
                  食べられる人（{group.ok.length} 人）
                </h3>
                {group.ok.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>
                    いません。
                  </p>
                ) : (
                  <div className="tags">
                    {group.ok.map((r) => (
                      <span className="badge ok" key={r.id}>
                        {label(r)}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {group.unconfirmed.length > 0 ? (
                <div>
                  <h3 style={{ fontSize: "0.92rem", margin: "0 0 0.45rem" }}>
                    アレルギーが未確認の人（{group.unconfirmed.length} 人）— 確認が取れるまで、出さない
                  </h3>
                  <div className="tags">
                    {group.unconfirmed.map((r) => (
                      <span className="badge warn" key={r.id}>
                        {label(r)}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              {group.blocked.length > 0 ? (
                <div>
                  <h3 style={{ fontSize: "0.92rem", margin: "0 0 0.45rem" }}>
                    アレルギーがあり、出せない人（{group.blocked.length} 人）
                  </h3>
                  <div className="tags">
                    {group.blocked.map((r) => (
                      <span className="badge danger" key={r.id}>
                        {label(r)}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      <section className="card stack">
        <h2 style={{ margin: 0 }}>使った記録（{uses.length} 件）</h2>
        {uses.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            まだ、使っていません。
          </p>
        ) : (
          <div className="table-wrap sticky-head">
            <table className="table">
              <thead>
                <tr>
                  <th className="col-nowrap">いつ</th>
                  <th className="col-nowrap">誰に</th>
                  <th className="col-num">何食</th>
                  <th className="col-nowrap">記録した人</th>
                  <th>メモ</th>
                </tr>
              </thead>
              <tbody>
                {uses.map((u) => (
                  <tr key={u.id}>
                    <td className="col-nowrap">{formatJstDateTime(u.usedAt)}</td>
                    <td className="col-nowrap">
                      <Link className="link" href={`/residents/${u.residentId}`}>
                        {u.residentName}
                      </Link>
                    </td>
                    <td className="col-num">{u.quantity} 食</td>
                    <td className="col-nowrap">{u.recordedByName ?? "—"}</td>
                    <td>{u.note ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{l.name}</h1>
        </div>
        <Link className="button small secondary" href="/leftovers">
          ← 余りの一覧へ
        </Link>
      </div>

      {active && canManage ? (
        <div className="split-layout">
          {mainContent}

          <aside className="sticky-panel stack">
            <section className="card stack">
              <div>
                <h2>使う</h2>
                <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
                  使ったら、誰に・何食かを記録して数量を減らします。0 になると使い切りで終了します。
                </p>
              </div>
              <UseLeftoverForm
                leftoverId={l.id}
                maxQuantity={l.quantity}
                residents={group.ok.map((r) => ({ id: r.id, label: label(r) }))}
              />
            </section>

            <section className="card">
              <details className="fold" style={{ marginBottom: 0 }}>
                <summary>変更する（名前・数量・賞味期限・アレルゲン）</summary>
                <div style={{ marginTop: "0.75rem" }}>
                  <LeftoverForm
                    action={updateLeftoverAction}
                    allergens={buildAllergenOptions(masters)}
                    submitLabel="保存する"
                    defaults={{
                      id: l.id,
                      name: l.name,
                      quantity: l.quantity,
                      expiresOn: l.expires_on,
                      reason: l.reason,
                      note: l.note ?? "",
                      allergyStatus: l.allergy_status,
                      allergenIds: allergenIds,
                    }}
                  />
                </div>
              </details>
            </section>

            <section className="card danger-zone" style={{ marginTop: 0 }}>
              <div>
                <h2 style={{ fontSize: "1.05rem", color: "var(--danger)" }}>廃棄</h2>
                <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
                  廃棄すると、終了として記録されます（いつ・誰が。残っていた数量も残ります）。
                </p>
              </div>
              <form action={discardLeftoverAction} className="stack">
                <input type="hidden" name="id" value={l.id} />
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="discard_note">
                    理由 <span className="hint">（任意）</span>
                  </label>
                  <input id="discard_note" name="note" type="text" placeholder="例: 賞味期限切れ" />
                </div>
                <button className="button danger" type="submit" style={{ width: "100%" }}>
                  廃棄として記録する
                </button>
              </form>
            </section>
          </aside>
        </div>
      ) : (
        mainContent
      )}
    </div>
  );
}
