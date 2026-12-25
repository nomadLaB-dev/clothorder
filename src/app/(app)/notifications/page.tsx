import Link from "next/link";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { resolveErrorMessage } from "@/lib/flash-messages";
import { formatJstDateTime } from "@/lib/dates/jst";
import { loadNotifications } from "@/lib/notifications/queries";
import { markReadAction } from "./actions";
import { TipHint } from "../page-title";

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const auth = await requireAuth();

  if (!hasPermission(auth.profile.role, "viewNotifications")) {
    return (
      <div className="stack">
        <h1>通知</h1>
        <p className="banner info" role="status">
          通知は、厨房に届きます。
        </p>
      </div>
    );
  }

  const { error } = await searchParams;
  const errorMessage = resolveErrorMessage(error);
  const items = await loadNotifications();
  const unread = items.filter((n) => !n.read).length;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
            <h1 style={{ margin: 0 }}>通知</h1>
            <TipHint>
              承認が要る依頼が届いたときと、承認なしで反映された変更（入所・退所・アレルギーの変更）をお知らせします。
            </TipHint>
            {unread > 0 ? (
              <span className="badge warn">未読 {unread} 件</span>
            ) : (
              <span className="badge ok">すべて既読</span>
            )}
            <span className="badge off">全 {items.length} 件</span>
          </div>
        </div>
        {unread > 0 ? (
          <form action={markReadAction}>
            <button className="button secondary" type="submit">
              すべて既読にする（{unread} 件）
            </button>
          </form>
        ) : null}
      </div>

      {errorMessage ? (
        <p className="banner error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {items.length === 0 ? (
        <p className="card muted" style={{ margin: 0 }}>
          通知は、まだありません。
        </p>
      ) : (
        <div className="stack" style={{ gap: "0.65rem" }}>
          {items.map((n) => (
            <article
              className={`card notification${n.read ? "" : " unread"}${n.text.tone === "danger" ? " danger" : ""}`}
              key={n.id}
              style={{ padding: "0.95rem 1.2rem" }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "0.75rem 1.25rem",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ flex: "1 1 24rem", minWidth: 0, display: "grid", gap: "0.3rem" }}>
                  <div className="notification-head">
                    {!n.read ? (
                      <span className="badge warn">未読</span>
                    ) : (
                      <span className="badge off">既読</span>
                    )}
                    {n.text.tone === "danger" ? <span className="badge danger">要確認</span> : null}
                    <strong>{n.text.headline}</strong>
                  </div>
                  {n.text.detail ? (
                    <div
                      style={{
                        fontSize: "0.92rem",
                        color: n.text.tone === "danger" ? "var(--danger)" : "var(--text-secondary, var(--muted))",
                        fontWeight: n.text.tone === "danger" ? 600 : 400,
                      }}
                    >
                      {n.text.detail}
                    </div>
                  ) : null}
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.75rem",
                    flexShrink: 0,
                    marginLeft: "auto",
                  }}
                >
                  <time
                    className="muted col-nowrap"
                    dateTime={n.createdAt}
                    style={{ fontSize: "0.84rem" }}
                  >
                    {formatJstDateTime(n.createdAt)}
                  </time>
                  <div className="btn-group">
                    <Link className="button small secondary" href={n.text.href}>
                      詳細
                    </Link>
                    {!n.read ? (
                      <form action={markReadAction}>
                        <input type="hidden" name="id" value={n.id} />
                        <button className="button small" type="submit">
                          既読にする
                        </button>
                      </form>
                    ) : null}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
