import { stringifyAuditData, describeAuditLog } from "@/lib/audit/describe";
import { MEAL_RECORD_ISSUE_LABELS, allergyStatusLabel, mealLabel } from "@/lib/audit/csv";
import type { AuditLogRow, MealRecordRow } from "@/lib/audit/queries";
import { isRole, ROLE_LABELS } from "@/lib/auth/roles";
import { formatJstDateTime } from "@/lib/dates/jst";

/** 詳細に出す JSON の、最大の長さ（画面が、重くならないように。全文は、CSV に出る） */
const MAX_DETAIL_CHARS = 1500;

function clip(text: string): string {
  return text.length > MAX_DETAIL_CHARS ? `${text.slice(0, MAX_DETAIL_CHARS)}…（全文は CSV で）` : text;
}

/** 操作ログの表 */
export function AuditLogsTable({
  rows,
  residentNames,
  accountNames,
  archive,
}: {
  rows: AuditLogRow[];
  residentNames: ReadonlyMap<string, string>;
  accountNames: ReadonlyMap<string, string>;
  archive: boolean;
}) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th className="col-nowrap">日時</th>
            <th>操作したユーザー</th>
            <th>依頼元の職員</th>
            <th>区分</th>
            <th>操作内容</th>
            <th>利用者</th>
            <th>詳細</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const d = describeAuditLog(row, { accountNames, recordId: row.record_id });
            const role = row.actor_role;
            const raw = row.action === "DELETE" ? row.old_data : row.new_data;
            return (
              <tr key={row.id}>
                <td className="col-nowrap">
                  {formatJstDateTime(row.created_at)}
                  {archive ? <span className="badge off" style={{ marginLeft: "0.4rem" }}>アーカイブ</span> : null}
                </td>
                <td>
                  {row.actor_name ?? <span className="muted">（不明）</span>}
                  {isRole(role) ? <span className={`badge role-${role}`} style={{ marginLeft: "0.4rem" }}>{ROLE_LABELS[role]}</span> : null}
                </td>
                <td>{row.staff_name ?? <span className="muted">—</span>}</td>
                <td className="col-nowrap">{d.categoryLabel}</td>
                <td>{d.title}</td>
                <td>{row.resident_id ? (residentNames.get(row.resident_id) ?? <span className="muted">（不明）</span>) : <span className="muted">—</span>}</td>
                <td>
                  {d.changes.length > 0 || (row.action !== "UPDATE" && raw) ? (
                    <details className="audit-detail">
                      <summary>見る</summary>
                      {d.changes.length > 0 ? (
                        <ul className="audit-changes">
                          {d.changes.map((c) => (
                            <li key={c.key}>
                              <strong>{c.label}</strong>: {c.before} → {c.after}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <pre>{clip(stringifyAuditData(raw))}</pre>
                      )}
                    </details>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const list = (v: string[] | null | undefined) => (v && v.length > 0 ? v.join("、") : "—");

/** 食事の提供記録の表 */
export function MealRecordsTable({ rows, archive }: { rows: MealRecordRow[]; archive: boolean }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th className="col-nowrap">日付</th>
            <th>食事</th>
            <th>利用者</th>
            <th>状態</th>
            <th>主食</th>
            <th>副食</th>
            <th>汁物</th>
            <th>食具・制限</th>
            <th>アレルギー</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const cancelled = r.status === "cancelled";
            const allergy = [allergyStatusLabel(r.allergy_status), list(r.allergens) === "—" ? "" : list(r.allergens)].filter(Boolean).join("：");
            const gear = [list(r.utensils) === "—" ? "" : list(r.utensils), list(r.restrictions) === "—" ? "" : list(r.restrictions)].filter(Boolean).join(" / ");
            return (
              <tr key={r.id} className={cancelled ? "inactive" : undefined}>
                <td className="col-nowrap">
                  {r.meal_date}
                  {archive ? <span className="badge off" style={{ marginLeft: "0.4rem" }}>アーカイブ</span> : null}
                </td>
                <td className="col-nowrap">{mealLabel(r.meal)}</td>
                <td>
                  {r.resident_name}
                  {r.room !== null ? <span className="muted">（{r.room}）</span> : null}
                </td>
                <td>
                  <span className={cancelled ? "badge off" : "badge ok"}>{cancelled ? "欠食" : "提供"}</span>
                  {r.issue ? (
                    <span className="badge warn" style={{ marginLeft: "0.4rem" }}>
                      {MEAL_RECORD_ISSUE_LABELS[r.issue] ?? r.issue}
                    </span>
                  ) : null}
                </td>
                <td>
                  {r.staple_cooking
                    ? `${r.staple_cooking}${r.staple_portion ? `（${r.staple_portion}）` : ""}${r.staple_grams !== null ? ` ${r.staple_grams} g` : ""}`
                    : "—"}
                </td>
                <td>{r.side_form ?? "—"}</td>
                <td>{r.soup_form ?? "—"}</td>
                <td>{gear || "—"}</td>
                <td>{allergy || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
