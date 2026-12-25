import Link from "next/link";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { auditHref, parseAuditFilters } from "@/lib/audit/filters";
import { sortMealsWithinResident } from "@/lib/audit/meal-order";
import {
  loadAccountNames,
  loadAuditLogPage,
  loadMealRecordPage,
  loadResidentOptions,
} from "@/lib/audit/queries";
import { PageTitle } from "../page-title";
import { AuditLogsTable, MealRecordsTable } from "./audit-tables";
import { AuditFilterBar, AuditPager, AuditTabs } from "./audit-toolbar";

export default async function AuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const auth = await requireAuth();

  if (!hasPermission(auth.profile.role, "viewAuditLogs")) {
    return (
      <div className="stack">
        <h1>操作ログ</h1>
        <p className="banner ok" role="status">
          操作ログは、システム管理者が見ます。
        </p>
      </div>
    );
  }

  const filters = parseAuditFilters(await searchParams);
  const archive = filters.scope === "archive";

  const [residents, accountNames] = await Promise.all([loadResidentOptions(), loadAccountNames()]);
  const residentNames = new Map(residents.map((r) => [r.id, r.name]));

  const logsPage = filters.tab === "logs" ? await loadAuditLogPage(filters) : null;
  const mealsPage = filters.tab === "meals" ? await loadMealRecordPage(filters) : null;
  const total = (logsPage ?? mealsPage)?.total ?? 0;
  const isEmpty = ((logsPage ?? mealsPage)?.rows.length ?? 0) === 0;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <PageTitle
            tip={
              <>
                誰が・いつ・何をしたかの記録と、毎日の食事（朝・昼・夕・おやつ）の提供記録です。見られるのは、システム管理者だけです。
                記録は 3 か月ぶんをここに置き、過ぎたものは、アーカイブへ移ります。
                ログアウトは、「ログアウト」ボタンを押したときだけ記録します（時間切れ・ブラウザを閉じた場合は、記録されません）。
              </>
            }
          >
            操作ログ
          </PageTitle>
        </div>
      </div>

      <AuditTabs filters={filters} />
      <AuditFilterBar filters={filters} residents={residents} />

      {archive ? (
        <p className="banner info" role="status">
          アーカイブ（3 か月を過ぎた記録）を表示しています。
        </p>
      ) : null}

      {isEmpty ? (
        <p className="card muted" style={{ margin: 0 }}>
          {filters.page > 1 && total > 0 ? (
            <>
              このページには、記録がありません。{" "}
              <Link className="link" href={auditHref(filters, { page: 1 })}>
                1 ページ目へ
              </Link>
            </>
          ) : (
            "条件に合う記録は、ありません。"
          )}
        </p>
      ) : (
        <section className="card stack">
          {logsPage ? (
            <AuditLogsTable rows={logsPage.rows} residentNames={residentNames} accountNames={accountNames} archive={archive} />
          ) : null}
          {mealsPage ? <MealRecordsTable rows={sortMealsWithinResident(mealsPage.rows)} archive={archive} /> : null}
          <AuditPager filters={filters} total={total} />
        </section>
      )}
    </div>
  );
}
