import { requireAuth } from "@/lib/auth/profile";
import { termsFor } from "@/lib/terms/terms";
import { hasPermission } from "@/lib/auth/permissions";
import { resolveErrorMessage, resolveSavedMessage } from "@/lib/flash-messages";
import { loadStaff } from "@/lib/staff/queries";
import { saveStaffAction, toggleStaffActiveAction } from "./actions";
import { PageTitle } from "../page-title";

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const auth = await requireAuth();
  const canManage = hasPermission(auth.profile.role, "manageStaff");
  const terms = termsFor(auth.profile.role);

  const { saved, error } = await searchParams;
  const savedMessage = resolveSavedMessage(saved);
  const errorMessage = resolveErrorMessage(error);
  const staff = await loadStaff();
  const activeCount = staff.filter((s) => s.is_active).length;

  const staffListSection = (
    <section className="card stack">
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: "0.75rem",
          flexWrap: "wrap",
        }}
      >
        <h2 style={{ margin: 0 }}>職員の一覧（有効 {activeCount} 人）</h2>
        <span className="badge off">全 {staff.length} 人</span>
      </div>

      {staff.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          職員が、まだ登録されていません。
          {canManage ? "右のフォームから追加してください。" : "介護施設に、登録を依頼してください。"}
        </p>
      ) : (
        <div className="table-wrap sticky-head">
          <table className="table">
            <thead>
              <tr>
                <th>名前</th>
                <th className="col-num">並び順</th>
                <th className="col-nowrap">状態</th>
                {canManage ? <th className="col-nowrap">操作</th> : null}
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.id} className={s.is_active ? undefined : "inactive"}>
                  {canManage ? (
                    <>
                      <td>
                        <form id={`save-${s.id}`} action={saveStaffAction}>
                          <input type="hidden" name="id" value={s.id} />
                        </form>
                        <input
                          className="table-input"
                          form={`save-${s.id}`}
                          name="name"
                          type="text"
                          required
                          maxLength={50}
                          defaultValue={s.name}
                          aria-label={`${s.name} の名前`}
                        />
                      </td>
                      <td className="col-num">
                        <input
                          className="table-input col-num"
                          form={`save-${s.id}`}
                          name="sort_order"
                          type="number"
                          min={0}
                          max={9999}
                          defaultValue={s.sort_order}
                          aria-label={`${s.name} の並び順`}
                          style={{ width: "5.5rem" }}
                        />
                      </td>
                      <td className="col-nowrap">
                        <span className={s.is_active ? "badge ok" : "badge off"}>
                          {s.is_active ? "有効" : "無効"}
                        </span>
                      </td>
                      <td className="col-nowrap">
                        <div className="btn-group">
                          <button className="button small" type="submit" form={`save-${s.id}`}>
                            保存
                          </button>
                          <form action={toggleStaffActiveAction}>
                            <input type="hidden" name="id" value={s.id} />
                            <input type="hidden" name="active" value={s.is_active ? "false" : "true"} />
                            <button className="button small secondary" type="submit">
                              {s.is_active ? "無効にする" : "有効にする"}
                            </button>
                          </form>
                        </div>
                      </td>
                    </>
                  ) : (
                    <>
                      <td>{s.name}</td>
                      <td className="col-num">{s.sort_order}</td>
                      <td className="col-nowrap">
                        <span className={s.is_active ? "badge ok" : "badge off"}>
                          {s.is_active ? "有効" : "無効"}
                        </span>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
        職員は、削除できません。退職などのときは、「無効にする」を使います（過去の{terms.request}の依頼元は、そのまま残ります）。
      </p>
    </section>
  );

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <PageTitle tip={<>介護施設の職員の一覧です。{terms.request}を送るときに、「誰からの{terms.request}か」を、ここから選びます（職員には、ログインのアカウントは作りません）。</>}>職員</PageTitle>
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

      {canManage ? (
        <div className="split-layout">
          {staffListSection}

          <aside className="sticky-panel">
            <section className="card stack">
              <h2 style={{ margin: 0 }}>職員を追加</h2>
              <form action={saveStaffAction} className="stack">
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="new-name">名前</label>
                  <input id="new-name" name="name" type="text" required maxLength={50} autoComplete="off" />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="new-order">
                    並び順 <span className="hint">（小さい順。任意）</span>
                  </label>
                  <input id="new-order" name="sort_order" type="number" min={0} max={9999} />
                </div>
                <button className="button" type="submit" style={{ width: "100%" }}>
                  追加する
                </button>
              </form>
            </section>
          </aside>
        </div>
      ) : (
        staffListSection
      )}
    </div>
  );
}
