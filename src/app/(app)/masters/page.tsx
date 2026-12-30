import { requireAuth } from "@/lib/auth/profile";
import { termsFor } from "@/lib/terms/terms";
import { hasPermission } from "@/lib/auth/permissions";
import { resolveErrorMessage, resolveSavedMessage } from "@/lib/flash-messages";
import { loadMasters, type Masters } from "@/lib/diet/queries";
import { MASTERS, type FieldDef, type MasterDef } from "@/lib/masters/config";
import { saveMasterAction, saveStaplePortionsAction, toggleMasterActiveAction } from "./actions";

type Row = Record<string, unknown> & { id: string; is_active: boolean };

function rowsFor(def: MasterDef, m: Masters): Row[] {
  const map: Record<MasterDef["table"], unknown[]> = {
    cooking_types: m.cookingTypes,
    portion_sizes: m.portionSizes,
    side_forms: m.sideForms,
    soup_forms: m.soupForms,
    utensils: m.utensils,
    restrictions: m.restrictions,
    allergens: m.allergens,
  };
  return map[def.table] as Row[];
}

function ReadOnlyValue({ field, value }: { field: FieldDef; value: unknown }) {
  if (field.type === "color") {
    return (
      <span className="swatch" style={{ background: String(value ?? "#FFFFFF") }}>
        {String(value ?? "")}
      </span>
    );
  }
  if (field.type === "bool") return <>{value ? "はい" : "いいえ"}</>;
  if (field.options) return <>{field.options.find((o) => o.value === value)?.label ?? String(value ?? "—")}</>;
  return <>{value === null || value === undefined || value === "" ? "—" : String(value)}</>;
}

function FieldInput({
  field,
  value,
  formId,
  mode,
}: {
  field: FieldDef;
  value: unknown;
  formId: string;
  mode: "create" | "update";
}) {
  // 作成後に変えられない項目（更新のとき）は、入力欄にしない
  if (field.createOnly && mode === "update") return <ReadOnlyValue field={field} value={value} />;

  switch (field.type) {
    case "text":
      return (
        <input
          className="table-input"
          type="text"
          name={field.name}
          form={formId}
          defaultValue={String(value ?? "")}
          aria-label={field.label}
          placeholder={mode === "create" ? `${field.label}を入力` : undefined}
          required={field.required}
        />
      );
    case "color":
      return (
        <input
          className="table-color"
          type="color"
          name={field.name}
          form={formId}
          defaultValue={String(value ?? "#FFFFFF")}
          aria-label={field.label}
        />
      );
    case "int":
      return (
        <input
          className="table-input col-num"
          type="number"
          name={field.name}
          form={formId}
          defaultValue={value === undefined || value === null ? "" : Number(value)}
          aria-label={field.label}
          placeholder={mode === "create" ? "順序" : undefined}
          step={1}
          style={{ width: "5.5rem" }}
        />
      );
    case "select":
      return (
        <select
          className="table-input"
          name={field.name}
          form={formId}
          defaultValue={String(value ?? field.options?.[0]?.value ?? "")}
          aria-label={field.label}
        >
          {field.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    case "bool":
      return (
        <input
          type="checkbox"
          name={field.name}
          form={formId}
          defaultChecked={mode === "create" ? true : Boolean(value)}
          aria-label={field.label}
        />
      );
  }
}

function MasterSection({ def, rows, canEdit }: { def: MasterDef; rows: Row[]; canEdit: boolean }) {
  const activeCount = rows.filter((r) => r.is_active).length;

  return (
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
        <div>
          <h2>{def.title}</h2>
          <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
            {def.description}
          </p>
        </div>
        <span className="badge off">
          有効 {activeCount} ／ 全 {rows.length} 件
        </span>
      </div>

      <div className="table-wrap sticky-head">
        <table className="table">
          <thead>
            <tr>
              {def.fields.map((f) => (
                <th key={f.name} className={f.type === "int" ? "col-num" : "col-nowrap"}>
                  {f.label}
                </th>
              ))}
              <th className="col-nowrap">状態</th>
              {canEdit ? <th className="col-nowrap">操作</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const formId = `save-${def.table}-${row.id}`;
              return (
                <tr key={row.id} className={row.is_active ? undefined : "inactive"}>
                  {def.fields.map((f) => (
                    <td
                      key={f.name}
                      className={f.type === "int" ? "col-num" : f.type === "bool" || f.type === "color" ? "col-nowrap" : undefined}
                    >
                      {canEdit ? (
                        <FieldInput field={f} value={row[f.name]} formId={formId} mode="update" />
                      ) : (
                        <ReadOnlyValue field={f} value={row[f.name]} />
                      )}
                    </td>
                  ))}
                  <td className="col-nowrap">
                    <span className={row.is_active ? "badge ok" : "badge off"}>
                      {row.is_active ? "有効" : "無効"}
                    </span>
                  </td>
                  {canEdit ? (
                    <td className="col-nowrap">
                      <div className="btn-group">
                        <form id={formId} action={saveMasterAction}>
                          <input type="hidden" name="table" value={def.table} />
                          <input type="hidden" name="id" value={row.id} />
                          <button className="button small" type="submit">
                            保存
                          </button>
                        </form>
                        <form action={toggleMasterActiveAction}>
                          <input type="hidden" name="table" value={def.table} />
                          <input type="hidden" name="id" value={row.id} />
                          <input type="hidden" name="active" value={row.is_active ? "false" : "true"} />
                          <button className="button small secondary" type="submit">
                            {row.is_active ? "無効にする" : "有効にする"}
                          </button>
                        </form>
                      </div>
                    </td>
                  ) : null}
                </tr>
              );
            })}
            {canEdit ? (
              <tr className="row-add">
                {def.fields.map((f) => (
                  <td
                    key={f.name}
                    className={f.type === "int" ? "col-num" : f.type === "bool" || f.type === "color" ? "col-nowrap" : undefined}
                  >
                    <FieldInput field={f} value={undefined} formId={`add-${def.table}`} mode="create" />
                  </td>
                ))}
                <td className="col-nowrap">
                  <span className="badge info">新規追加</span>
                </td>
                <td className="col-nowrap">
                  <form id={`add-${def.table}`} action={saveMasterAction}>
                    <input type="hidden" name="table" value={def.table} />
                    <button className="button small" type="submit">
                      追加
                    </button>
                  </form>
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {canEdit ? (
        <p className="muted" style={{ margin: 0, fontSize: "0.84rem" }}>
          削除はできません。使わなくなったものは「無効にする」と、新しい食箋で選べなくなります（過去の食箋は、そのまま残ります）。
        </p>
      ) : null}
    </section>
  );
}

function StaplePortionsSection({ m, canEdit, instruction }: { m: Masters; canEdit: boolean; instruction: string }) {
  const rice = m.cookingTypes.filter((c) => c.is_rice);
  const portions = new Map(m.staplePortions.map((p) => [`${p.cooking_type_id}:${p.portion_size_id}`, p]));

  return (
    <section className="card stack">
      <div>
        <h2>主食の提供量（炊飯前の米の重さと、炊く水の量）</h2>
        <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
          1 食あたりの、炊飯前の米の重さ（g）と、炊く水の量（ml）です。炊飯量の計算に使います。米が空欄の組み合わせは、未設定として扱います。水が空欄の組み合わせがあると、{instruction}の水の合計は、「未設定」と表示します。
        </p>
      </div>

      <form action={saveStaplePortionsAction} className="stack">
        <div className="table-wrap sticky-head">
          <table className="table grams-grid">
            <thead>
              <tr>
                <th className="col-nowrap">炊き方</th>
                {m.portionSizes.map((p) => (
                  <th key={p.id} className="col-num">
                    {p.name}
                    {p.is_active ? null : <span className="muted">（無効）</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rice.map((c) => (
                <tr key={c.id} className={c.is_active ? undefined : "inactive"}>
                  <td className="col-nowrap">
                    <strong>{c.name}</strong>
                  </td>
                  {m.portionSizes.map((p) => {
                    const portion = portions.get(`${c.id}:${p.id}`);
                    return (
                      <td key={p.id} className="col-num">
                        {canEdit ? (
                          <div className="portion-cell">
                            <label>
                              <span className="muted">米</span>
                              <input
                                className="table-input col-num"
                                type="number"
                                name={`grams_${c.id}_${p.id}`}
                                defaultValue={portion?.grams ?? ""}
                                step="0.1"
                                min="0.1"
                                max="2000"
                                aria-label={`${c.name}・${p.name}の提供量（米・g）`}
                              />
                              <span className="muted">g</span>
                            </label>
                            <label>
                              <span className="muted">水</span>
                              <input
                                className="table-input col-num"
                                type="number"
                                name={`water_${c.id}_${p.id}`}
                                defaultValue={portion?.water_ml ?? ""}
                                step="0.1"
                                min="0.1"
                                max="5000"
                                aria-label={`${c.name}・${p.name}の水の量（ml）`}
                              />
                              <span className="muted">ml</span>
                            </label>
                          </div>
                        ) : portion !== undefined ? (
                          <div className="portion-cell">
                            <span>米 {portion.grams} g</span>
                            <span>水 {portion.water_ml !== null ? `${portion.water_ml} ml` : "—"}</span>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {canEdit ? (
          <div>
            <button className="button mobile-full-btn" type="submit">
              提供量を保存
            </button>
          </div>
        ) : null}
      </form>
    </section>
  );
}

export default async function MastersPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const auth = await requireAuth();
  const role = auth.profile.role;
  const terms = termsFor(role);

  const { saved, error } = await searchParams;
  const savedMessage = resolveSavedMessage(saved);
  const errorMessage = resolveErrorMessage(error);
  const masters = await loadMasters();

  const stapleDefs = MASTERS.filter((d) => d.table === "cooking_types" || d.table === "portion_sizes");
  const sideSoupDefs = MASTERS.filter((d) => d.table === "side_forms" || d.table === "soup_forms");
  const attrDefs = MASTERS.filter((d) => d.table === "utensils" || d.table === "restrictions");
  const allergenDefs = MASTERS.filter((d) => d.table === "allergens");

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>マスタ</h1>
          <p className="muted" style={{ margin: 0 }}>
            食箋・{terms.instruction}・食札で使う選択肢と、主食の提供量（g）を管理します。
          </p>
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

      {hasPermission(role, "manageCookingMasters") || hasPermission(role, "manageAttributeMasters") ? null : (
        <p className="banner info" role="status">
          この画面は、閲覧のみです。変更は、管理者が行います。
        </p>
      )}

      <nav className="section-nav" aria-label="マスタの区分へ移動">
        <a href="#sec-staple">主食・量・提供量</a>
        <a href="#sec-side-soup">副食・汁物</a>
        <a href="#sec-attrs">食具・制限</a>
        <a href="#sec-allergens">アレルゲン</a>
      </nav>

      <div id="sec-staple" className="stack" style={{ scrollMarginTop: "4.25rem" }}>
        {stapleDefs.map((def) => (
          <MasterSection
            key={def.table}
            def={def}
            rows={rowsFor(def, masters)}
            canEdit={hasPermission(role, def.permission)}
          />
        ))}
        <StaplePortionsSection m={masters} canEdit={hasPermission(role, "manageCookingMasters")} instruction={terms.instruction} />
      </div>

      <div id="sec-side-soup" className="stack" style={{ scrollMarginTop: "4.25rem" }}>
        {sideSoupDefs.map((def) => (
          <MasterSection
            key={def.table}
            def={def}
            rows={rowsFor(def, masters)}
            canEdit={hasPermission(role, def.permission)}
          />
        ))}
      </div>

      <div id="sec-attrs" className="stack" style={{ scrollMarginTop: "4.25rem" }}>
        {attrDefs.map((def) => (
          <MasterSection
            key={def.table}
            def={def}
            rows={rowsFor(def, masters)}
            canEdit={hasPermission(role, def.permission)}
          />
        ))}
      </div>

      <div id="sec-allergens" className="stack" style={{ scrollMarginTop: "4.25rem" }}>
        {allergenDefs.map((def) => (
          <MasterSection
            key={def.table}
            def={def}
            rows={rowsFor(def, masters)}
            canEdit={hasPermission(role, def.permission)}
          />
        ))}
      </div>
    </div>
  );
}
