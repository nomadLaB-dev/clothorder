import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { ROLES, ROLE_LABELS, type Role } from "@/lib/auth/roles";
import { formatJstDateTime } from "@/lib/dates/jst";
import { resolveErrorMessage, resolveSavedMessage } from "@/lib/flash-messages";
import { createClient } from "@/lib/supabase/server";
import { CreateAccountForm, ResetPasswordForm } from "./account-forms";
import { setActiveAction, setRoleAction } from "./actions";
import { PageTitle } from "../page-title";

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const auth = await requireAuth();

  if (!hasPermission(auth.profile.role, "manageAccounts")) {
    return (
      <div className="stack">
        <h1>アカウント</h1>
        <p className="banner ok" role="status">
          アカウントの管理は、システム管理者が行います。
        </p>
      </div>
    );
  }

  const { saved, error } = await searchParams;
  const savedMessage = resolveSavedMessage(saved);
  const errorMessage = resolveErrorMessage(error);

  const supabase = await createClient();
  const { data, error: loadError } = await supabase.rpc("list_accounts");
  if (loadError) throw new Error(`アカウントを読み込めませんでした: ${loadError.message}`);
  const accounts = data ?? [];
  const activeCount = accounts.filter((a) => a.is_active).length;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <PageTitle tip={<>介護施設・厨房・システム管理者の、ログイン用アカウントを管理します。ログインは、メールアドレス（ID）とパスワードです。</>}>アカウント</PageTitle>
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

      <div className="split-layout">
        <section className="card stack">
          <h2 style={{ margin: 0 }}>アカウントの一覧（有効 {activeCount} 人）</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>表示名</th>
                  <th>メールアドレス（ID）</th>
                  <th>ロール</th>
                  <th className="col-nowrap">状態</th>
                  <th className="col-nowrap">最終ログイン</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((a) => {
                  const isSelf = a.id === auth.profile.id;
                  return (
                    <tr key={a.id} className={a.is_active ? undefined : "inactive"}>
                      <td>
                        {a.display_name}
                        {isSelf ? <span className="muted">（自分）</span> : null}
                      </td>
                      <td>{a.email}</td>
                      <td>
                        <form action={setRoleAction} className="row">
                          <input type="hidden" name="id" value={a.id} />
                          <select name="role" defaultValue={a.role} disabled={isSelf} aria-label={`${a.display_name} のロール`}>
                            {ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                              </option>
                            ))}
                          </select>
                          {isSelf ? null : (
                            <button className="button small secondary" type="submit">
                              変更
                            </button>
                          )}
                        </form>
                      </td>
                      <td>
                        <span className={a.is_active ? "badge ok" : "badge off"}>{a.is_active ? "有効" : "無効"}</span>
                      </td>
                      <td className="col-nowrap">{a.last_sign_in_at ? formatJstDateTime(a.last_sign_in_at) : "—"}</td>
                      <td>
                        <div className="stack" style={{ gap: "0.5rem" }}>
                          <ResetPasswordForm id={a.id} name={a.display_name} />
                          {isSelf ? null : (
                            <form action={setActiveAction}>
                              <input type="hidden" name="id" value={a.id} />
                              <input type="hidden" name="active" value={a.is_active ? "false" : "true"} />
                              <button className="button small secondary" type="submit">
                                {a.is_active ? "無効にする" : "有効にする"}
                              </button>
                            </form>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ margin: 0 }}>
            アカウントは、削除できません。退職などのときは、「無効にする」を使います（データが見えなくなり、ログインもできなくなります）。
            自分自身のロール変更・無効化はできません。最後のシステム管理者を、外すこともできません。
          </p>
        </section>

        <section className="card stack">
          <h2 style={{ margin: 0 }}>アカウントを追加</h2>
          <CreateAccountForm />
        </section>
      </div>
    </div>
  );
}

export type { Role };
