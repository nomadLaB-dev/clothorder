import Link from "next/link";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { resolveErrorMessage } from "@/lib/flash-messages";
import { formatJstDateTime } from "@/lib/dates/jst";
import { loadNotifications } from "@/lib/notifications/queries";
import {
  billingDateOfRequest,
  isValidYearMonth,
  type CancellationFeeStatus,
} from "@/lib/requests/cancellation-fee";
import { createClient } from "@/lib/supabase/server";
import { markReadAction } from "./actions";
import { TipHint } from "../page-title";

interface DischargedFeeAction {
  href: string;
  label: string;
  isChecking: boolean;
}

function monthFromPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const endDate = (payload as Record<string, unknown>).end_date;
  if (typeof endDate !== "string") return null;
  const ym = endDate.slice(0, 7);
  return isValidYearMonth(ym) ? ym : null;
}

async function loadDischargedFeeActions(
  notificationIds: string[],
  canManageFees: boolean,
): Promise<Map<string, DischargedFeeAction>> {
  const actions = new Map<string, DischargedFeeAction>();
  if (notificationIds.length === 0) return actions;

  const supabase = await createClient();
  const { data: dischargedNotifs, error: notifErr } = await supabase
    .from("notifications")
    .select("id, request_id, payload")
    .in("id", notificationIds)
    .eq("kind", "discharged");
  if (notifErr || !dischargedNotifs || dischargedNotifs.length === 0) return actions;

  const requestIds = [
    ...new Set(
      dischargedNotifs
        .map((n) => n.request_id)
        .filter((id): id is string => typeof id === "string"),
    ),
  ];

  const reqById = new Map<
    string,
    {
      id: string;
      start_date: string | null;
      end_date: string | null;
      created_at: string;
      cancellation_fee_status: CancellationFeeStatus | null;
    }
  >();

  if (requestIds.length > 0) {
    const { data: requests, error: reqErr } = await supabase
      .from("requests")
      .select("id, start_date, end_date, created_at, cancellation_fee_status")
      .in("id", requestIds);
    if (!reqErr && requests) {
      for (const r of requests) {
        reqById.set(r.id, r);
      }
    }
  }

  for (const dn of dischargedNotifs) {
    const req = dn.request_id ? reqById.get(dn.request_id) : undefined;
    const feeStatus = req?.cancellation_fee_status ?? null;
    const month = req ? billingDateOfRequest(req).slice(0, 7) : monthFromPayload(dn.payload);
    const validMonth = month && isValidYearMonth(month) ? month : null;

    if (feeStatus === "checking") {
      actions.set(dn.id, {
        href: validMonth
          ? `/requests/cancellation-fees?month=${validMonth}&status=checking`
          : "/requests/cancellation-fees?status=checking",
        label: "キャンセル料を確認",
        isChecking: true,
      });
    } else if (feeStatus !== null) {
      actions.set(dn.id, {
        href: validMonth
          ? `/requests/cancellation-fees?month=${validMonth}&status=all`
          : "/requests/cancellation-fees?status=all",
        label: "キャンセル料を確認",
        isChecking: false,
      });
    } else {
      actions.set(dn.id, {
        href: "/requests?tab=all",
        label: canManageFees ? "キャンセル料を記録" : "依頼履歴",
        isChecking: false,
      });
    }
  }

  return actions;
}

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

  const canViewFees = hasPermission(auth.profile.role, "viewCancellationFees");
  const canManageFees = hasPermission(auth.profile.role, "manageCancellationFees");
  const { error } = await searchParams;
  const errorMessage = resolveErrorMessage(error);
  const items = await loadNotifications();
  const dischargedFeeActions = canViewFees
    ? await loadDischargedFeeActions(
        items.map((n) => n.id),
        canManageFees,
      )
    : new Map<string, DischargedFeeAction>();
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
          {items.map((n) => {
            const feeAction = dischargedFeeActions.get(n.id);
            return (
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
                      {feeAction?.isChecking ? (
                        <span className="badge warn">キャンセル料確認中</span>
                      ) : null}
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
                      justifyContent: "flex-end",
                      gap: "0.75rem",
                      flexShrink: 0,
                      flexWrap: "wrap",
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
                      {feeAction ? (
                        <Link className="button small secondary" href={feeAction.href}>
                          {feeAction.label}
                        </Link>
                      ) : null}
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
            );
          })}
        </div>
      )}
    </div>
  );
}
