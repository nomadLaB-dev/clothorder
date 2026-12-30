import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/profile";
import { termsFor } from "@/lib/terms/terms";
import { hasPermission } from "@/lib/auth/permissions";
import { ALLERGY_STATUS_LABELS, describeAllergy, describeProfile } from "@/lib/diet/describe";
import { formatAge, formatBirthDate } from "@/lib/dates/age";
import { toJstDateString } from "@/lib/dates/jst";
import { buildAllergenOptions, buildDietFieldOptions } from "@/lib/diet/options";
import { REQUEST_KIND_LABELS, describeRequestPeriod } from "@/lib/requests/kinds";
import { loadRequests } from "@/lib/requests/queries";
import type { DietFieldDefaults } from "../diet-profile-fields";
import { AllergyChangeForm, ReadmissionForm } from "./change-forms";
import { MEAL_LABELS } from "@/lib/diet/labels";
import { isSameStart } from "@/lib/diet/profile";
import { loadMasters, loadResidentViews, toLookup, type ResidencyStatus } from "@/lib/diet/queries";
import { loadSnackByResident } from "@/lib/snack/queries";
import { describeSnackException, describeSnackSetting, snackLabel, snackOn } from "@/lib/snack/resolve";
import { parseTimeOfDay } from "@/lib/meals/serve-times";
import { hasMealsFrom } from "@/lib/requests/stay";
import { loadDeadlineSettings, loadServeTimes } from "@/lib/settings/queries";
import { DischargeForm } from "./discharge-form";
import { EditInfoForm } from "./edit-info-form";
import { formatFloor } from "@/lib/diet/rooms";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS_LABELS: Record<ResidencyStatus, string> = {
  resident: "入所中",
  upcoming: "入所予定",
  left: "退所済み",
  pending: "入所承認待ち",
  never: "未入所",
};

function slotText(date: string, meal: keyof typeof MEAL_LABELS) {
  return `${date}（${MEAL_LABELS[meal]}から）`;
}

export default async function ResidentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sent?: string; discharged?: string }>;
}) {
  const auth = await requireAuth();
  const role = auth.profile.role;
  const terms = termsFor(role);

  const { id } = await params;
  const { sent, discharged } = await searchParams;
  if (!UUID_RE.test(id)) notFound();

  const [masters, views, pendingRequests, deadline, serveTimes, snackByResident] = await Promise.all([
    loadMasters(),
    loadResidentViews({ id }),
    loadRequests({ residentId: id, status: "pending" }),
    loadDeadlineSettings(),
    loadServeTimes(),
    loadSnackByResident([id]),
  ]);
  const view = views[0];
  if (!view) notFound();

  const lookup = toLookup(masters);
  const { resident, periods, versions, current, allergy: allergyRow, status } = view;
  const allergy = describeAllergy(allergyRow, lookup);
  const currentDesc = current ? describeProfile(current, lookup) : null;
  const now = new Date();
  const today = toJstDateString(now);

  const canEdit = hasPermission(role, "editResident");
  const canRequest = hasPermission(role, "submitRequest");
  const isCurrentlyAdmitted = periods.some((p) => p.end_date === null);

  const defaults: DietFieldDefaults | undefined = current
    ? {
        cooking: current.staple_cooking_type_id,
        portion: current.staple_portion_size_id ?? undefined,
        side: current.side_form_id,
        soup: current.soup_form_id,
        cardNote: current.card_note ?? "",
        utensils: [...current.utensil_ids],
        restrictions: [...current.restriction_ids],
        meals: Object.fromEntries(
          current.meals.map((m) => [
            m.meal,
            {
              cooking: m.staple_cooking_type_id ?? undefined,
              portion: m.staple_portion_size_id ?? undefined,
              side: m.side_form_id ?? undefined,
              soup: m.soup_form_id ?? undefined,
            },
          ]),
        ),
        skips: Object.fromEntries((current.skips ?? []).map((k) => [k.meal, [...k.weekdays]])),
      }
    : undefined;
  // おやつ（基本食箋とは別の、専用のデータ）
  const snack = snackByResident.get(id) ?? { settings: [], exceptions: [] };
  const snackToday = snackOn(snack.settings, snack.exceptions, today);
  const snackUpcoming = snack.exceptions.filter((e) => e.end_date >= today).sort((a, b) => (a.start_date < b.start_date ? -1 : 1));
  const admitted = periods.length > 0;
  // 退所済み（もう食事を提供しない）の利用者は、食事の変更を出せない。DB も、入所期間の外を断る
  const canChangeMeals = hasMealsFrom(periods, today);
  const ageLabel = formatAge(resident.birth_date, today);

  const statusBadgeClass =
    status === "resident" ? "badge ok" : status === "pending" || status === "upcoming" ? "badge warn" : "badge off";
  const versionItems = versions.map((v, idx) => ({
    v,
    d: describeProfile(v, lookup),
    isLatest: idx === 0,
    // 同じ開始の、より新しい版がある（新しい順に並んでいるので、ひとつ上を見る）
    corrected: idx > 0 && isSameStart(versions[idx - 1], v),
  }));

  return (
    <div className="stack">
      <header className="card resident-sticky-head">
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: "1rem",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "grid", gap: "0.25rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
              <h1 style={{ margin: 0 }}>{resident.name} 様</h1>
              {resident.furigana ? <span className="muted">{resident.furigana}</span> : null}
              <span className={statusBadgeClass}>{STATUS_LABELS[status]}</span>
            </div>
            <div className="muted num" style={{ display: "flex", gap: "1rem", flexWrap: "wrap", fontSize: "0.88rem" }}>
              <span>
                部屋: <strong>{resident.room ?? "—"}</strong>
                {resident.floor !== null ? `（${formatFloor(resident.floor)}）` : ""}
              </span>
              <span>
                年齢: <strong>{ageLabel}</strong>
                {resident.birth_date ? `（${formatBirthDate(resident.birth_date)}）` : ""}
              </span>
              {currentDesc ? (
                <span>
                  主食:{" "}
                  <span className="swatch" style={{ background: currentDesc.stapleColor }}>
                    {currentDesc.staple}
                  </span>
                </span>
              ) : null}
            </div>
          </div>

          <div className="page-actions">
            {canRequest && canChangeMeals ? (
              <Link className="button secondary small" href={`/requests/new?residentId=${resident.id}`}>
                食事・おやつの{terms.request}
              </Link>
            ) : null}
            <Link className="button secondary small" href="/residents">
              ← 利用者の一覧へ
            </Link>
          </div>
        </div>

        <div className="tags">
          <span className="muted" style={{ fontSize: "0.82rem", fontWeight: 700 }}>
            アレルギー:
          </span>
          <span
            className={
              allergy.status === "present" ? "badge danger" : allergy.status === "unconfirmed" ? "badge warn" : "badge off"
            }
          >
            {ALLERGY_STATUS_LABELS[allergy.status]}
          </span>
          {allergy.names.map((n) => (
            <span className="badge danger" key={n}>
              {n}
            </span>
          ))}
          {allergy.note ? (
            <span className="muted" style={{ fontSize: "0.82rem" }}>
              （{allergy.note}）
            </span>
          ) : null}
        </div>

        <nav className="section-nav" aria-label="ページ内セクション移動">
          <a href="#overview">食箋・アレルギー</a>
          {canRequest && !isCurrentlyAdmitted ? <a href="#readmission">再入所の手続き</a> : null}
          <a href="#basic-info">基本情報</a>
          {admitted ? <a href="#snack">おやつ</a> : null}
          {versions.length > 1 ? <a href="#history">基本食箋の履歴</a> : null}
          {canRequest && isCurrentlyAdmitted ? <a href="#discharge">退所・死去の手続き</a> : null}
        </nav>
      </header>

      {sent === "1" ? (
        <p className="banner ok" role="status">
          入所を反映しました（食数に入ります）。厨房に通知しました。
        </p>
      ) : null}

      {discharged === "1" ? (
        <p className="banner ok" role="status">
          退所を反映しました（最後の食事より後ろは、食数から外れます）。厨房に通知しました。
        </p>
      ) : null}

      {pendingRequests.length > 0 ? (
        <section className="banner warn">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "1rem", flexWrap: "wrap" }}>
            <strong>承認待ちの{terms.request}が {pendingRequests.length} 件あります</strong>
            <Link className="link" href="/requests">
              {terms.request}の一覧を見る →
            </Link>
          </div>
          <ul style={{ margin: "0.4rem 0 0", paddingLeft: "1.2rem" }}>
            {pendingRequests.map(({ request: r }) => (
              <li key={r.id}>
                <strong>{REQUEST_KIND_LABELS[r.kind]}</strong>：{describeRequestPeriod(r)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div id="overview" className="two-col-grid resident-section">
        <section className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "0.75rem", flexWrap: "wrap", marginBottom: "0.65rem" }}>
            <h2 style={{ margin: 0 }}>現在の基本食箋</h2>
            {current ? (
              <span className="muted num" style={{ fontSize: "0.82rem" }}>
                {slotText(current.valid_from, current.valid_from_meal)}適用の版
              </span>
            ) : null}
          </div>

          {currentDesc && current ? (
            <dl className="facts">
              <dt>主食</dt>
              <dd>
                <span className="swatch" style={{ background: currentDesc.stapleColor }}>
                  {currentDesc.staple}
                </span>
              </dd>
              <dt>副食</dt>
              <dd>{currentDesc.side}</dd>
              <dt>汁物</dt>
              <dd>{currentDesc.soup}</dd>
              <dt>食具</dt>
              <dd>{currentDesc.utensils.length > 0 ? currentDesc.utensils.join("・") : "—"}</dd>
              <dt>制限</dt>
              <dd>
                <div className="tags">
                  {currentDesc.restrictions.length > 0
                    ? currentDesc.restrictions.map((r) => (
                        <span className="badge" key={r}>
                          {r}
                        </span>
                      ))
                    : "—"}
                </div>
              </dd>
              <dt>食札の特記</dt>
              <dd>
                {currentDesc.cardNote ? (
                  <strong style={{ color: "var(--danger)" }}>{currentDesc.cardNote}</strong>
                ) : (
                  "—"
                )}
              </dd>
              {currentDesc.overrides.length > 0 ? (
                <>
                  <dt>食事ごとの違い</dt>
                  <dd>
                    {currentDesc.overrides.map((o) => (
                      <div key={o.meal}>
                        <strong>{MEAL_LABELS[o.meal]}</strong>：{o.parts.join("、")}
                      </div>
                    ))}
                  </dd>
                </>
              ) : null}
              {currentDesc.skips.length > 0 ? (
                <>
                  <dt>提供しない食事</dt>
                  <dd>{currentDesc.skips.join("、")}</dd>
                </>
              ) : null}
            </dl>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              基本食箋が、まだ登録されていません。
            </p>
          )}

          {canRequest && defaults && canChangeMeals ? (
            <div style={{ marginTop: "0.9rem" }}>
              <Link
                className="button secondary small mobile-full-btn"
                href={`/requests/new?residentId=${resident.id}&category=diet`}
              >
                食箋の変更を{terms.request}する →
              </Link>
            </div>
          ) : null}
        </section>

        <div className="stack">
          <section className="card">
            <h2>アレルギー</h2>
            <div className="tags">
              <span
                className={
                  allergy.status === "present"
                    ? "badge danger"
                    : allergy.status === "unconfirmed"
                      ? "badge warn"
                      : "badge off"
                }
              >
                {ALLERGY_STATUS_LABELS[allergy.status]}
              </span>
              {allergy.names.map((n) => (
                <span className="badge danger" key={n}>
                  {n}
                </span>
              ))}
            </div>
            {allergy.note ? <p style={{ marginBottom: 0 }}>{allergy.note}</p> : null}
            {allergy.status === "unconfirmed" ? (
              <p className="banner warn" style={{ marginTop: "0.75rem" }}>
                アレルギーの確認が、まだ取れていません。確認でき次第更新してください。
              </p>
            ) : null}
            {canRequest && admitted ? (
              <details className="fold" style={{ marginTop: "0.9rem", marginBottom: 0 }}>
                <summary>アレルギーを変更する（承認なしで、すぐ反映されます）</summary>
                <p className="muted" style={{ marginTop: 0 }}>
                  保存すると、<strong>すぐ反映</strong>されます。変更の履歴が残り、厨房に通知されます（アレルゲンを消す変更は、目立つ形で通知されます）。
                </p>
                <AllergyChangeForm
                  residentId={resident.id}
                  allergens={buildAllergenOptions(masters)}
                  defaults={{
                    status: allergy.status,
                    allergenIds: [...allergyRow.allergen_ids],
                    note: allergy.note ?? "",
                  }}
                />
              </details>
            ) : (
              <p className="muted" style={{ marginBottom: 0, fontSize: "0.85rem" }}>
                アレルギーの変更は、介護施設が行うと、すぐ反映されます（厨房に通知されます）。
              </p>
            )}
          </section>

          <section className="card">
            <h2>入所期間</h2>
            {periods.length > 0 ? (
              <ul className="num" style={{ margin: 0, paddingLeft: "1.2rem" }}>
                {periods.map((p) => (
                  <li key={p.id}>
                    {slotText(p.start_date, p.start_meal)}
                    {p.start_time ? `（${parseTimeOfDay(p.start_time)} 入所）` : ""} 〜{" "}
                    {p.end_date && p.end_meal ? (
                      `${p.end_date}（${MEAL_LABELS[p.end_meal]}まで${p.end_time ? `・${parseTimeOfDay(p.end_time)} 退所` : ""}）`
                    ) : (
                      <span className="badge ok">入所中</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                入所期間の記録がありません。
              </p>
            )}
          </section>
        </div>
      </div>

      {canRequest && !isCurrentlyAdmitted ? (
        <section
          id="readmission"
          className="card resident-section"
          style={{ borderColor: "var(--primary-border)" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap", marginBottom: "0.5rem" }}>
            <h2 style={{ margin: 0 }}>再入所の手続き</h2>
            <span className="badge info">承認なしで即時反映</span>
          </div>
          <ReadmissionForm
            residentId={resident.id}
            options={buildDietFieldOptions(masters)}
            allergens={buildAllergenOptions(masters)}
            dietDefaults={defaults}
            snackDefault={(snack.settings[0]?.weekday_mask ?? 0) > 0}
            allergyDefaults={{
              status: allergy.status,
              allergenIds: [...allergyRow.allergen_ids],
              note: allergy.note ?? "",
            }}
            today={today}
            now={now.toISOString()}
            deadline={deadline}
            serveTimes={serveTimes}
          />
        </section>
      ) : null}

      <section id="basic-info" className="card resident-section">
        <h2>基本情報</h2>
        {canEdit ? (
          <EditInfoForm resident={resident} today={today} />
        ) : (
          <dl className="facts">
            <dt>氏名</dt>
            <dd>{resident.name}</dd>
            <dt>ふりがな</dt>
            <dd>{resident.furigana ?? "—"}</dd>
            <dt>生年月日</dt>
            <dd className="num">
              {formatBirthDate(resident.birth_date)}
              {resident.birth_date ? `（${ageLabel}）` : ""}
            </dd>
            <dt>部屋</dt>
            <dd className="num">
              {resident.room ?? "—"}
              {resident.floor !== null ? `（${formatFloor(resident.floor)}）` : ""}
            </dd>
            {resident.is_tasting ? (
              <>
                <dt>区分</dt>
                <dd>入所者数に数えない（検食など）</dd>
              </>
            ) : null}
          </dl>
        )}
      </section>

      {admitted ? (
        <section id="snack" className="card resident-section">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "0.75rem", flexWrap: "wrap", marginBottom: "0.65rem" }}>
            <h2 style={{ margin: 0 }}>おやつ</h2>
            <span className={snackToday ? "badge ok" : "badge off"}>今日: {snackLabel(snackToday)}</span>
          </div>

          <dl className="facts">
            <dt>基本の設定</dt>
            <dd>
              {snack.settings.length > 0 ? (
                <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                  {snack.settings.map((s, idx) => (
                    <li key={s.id}>
                      {describeSnackSetting(s)}
                      {idx === 0 ? (
                        <span className="badge ok" style={{ marginLeft: "0.4rem" }}>
                          最新
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                "なし（設定がありません）"
              )}
            </dd>
            <dt>期間限定</dt>
            <dd>
              {snackUpcoming.length > 0 ? (
                <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                  {snackUpcoming.map((e) => (
                    <li key={e.id}>{describeSnackException(e)}</li>
                  ))}
                </ul>
              ) : (
                "—"
              )}
            </dd>
          </dl>

          {canRequest && canChangeMeals ? (
            <div style={{ marginTop: "0.9rem" }}>
              <Link
                className="button secondary small mobile-full-btn"
                href={`/requests/new?residentId=${resident.id}&category=snack`}
              >
                おやつの変更を{terms.request}する →
              </Link>
            </div>
          ) : (
            <p className="muted" style={{ margin: "0.75rem 0 0" }}>
              {!canChangeMeals
                ? "退所済みのため、おやつは変更できません。再入所の手続きをしてください。"
                : `おやつの変更は、介護施設が${terms.request}し、厨房が承認すると、反映されます。`}
            </p>
          )}
        </section>
      ) : null}

      {versions.length > 1 ? (
        <section id="history" className="card resident-section">
          <h2>基本食箋の履歴</h2>
          <div className="table-wrap sticky-head desktop-only">
            <table className="table">
              <thead>
                <tr>
                  <th className="col-nowrap">適用開始</th>
                  <th className="col-nowrap">主食</th>
                  <th className="col-nowrap">副食</th>
                  <th className="col-nowrap">汁物</th>
                </tr>
              </thead>
              <tbody>
                {versionItems.map(({ v, d, isLatest, corrected }) => (
                  <tr key={v.id}>
                    <td className="col-nowrap num">
                      {slotText(v.valid_from, v.valid_from_meal)}
                      {isLatest ? (
                        <span className="badge ok" style={{ marginLeft: "0.4rem" }}>
                          最新
                        </span>
                      ) : null}
                      {corrected ? (
                        <span className="badge off" style={{ marginLeft: "0.4rem" }}>
                          訂正前
                        </span>
                      ) : null}
                    </td>
                    <td className="col-nowrap">
                      <span className="swatch" style={{ background: d.stapleColor }}>
                        {d.staple}
                      </span>
                    </td>
                    <td className="col-nowrap">{d.side}</td>
                    <td className="col-nowrap">{d.soup}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mobile-card-list mobile-only">
            {versionItems.map(({ v, d, isLatest, corrected }) => (
              <article key={v.id} className={corrected ? "mobile-card is-inactive" : "mobile-card"}>
                <div className="mobile-card-head">
                  <div className="mobile-card-title num">{slotText(v.valid_from, v.valid_from_meal)}</div>
                  <div className="tags">
                    {isLatest ? <span className="badge ok">最新</span> : null}
                    {corrected ? <span className="badge off">訂正前</span> : null}
                  </div>
                </div>
                <div className="mobile-card-grid">
                  <div className="mobile-card-kv">
                    <span className="muted">主食</span>
                    <span>
                      <span className="swatch" style={{ background: d.stapleColor }}>
                        {d.staple}
                      </span>
                    </span>
                  </div>
                  <div className="mobile-card-kv">
                    <span className="muted">副食</span>
                    <span>{d.side}</span>
                  </div>
                  <div className="mobile-card-kv">
                    <span className="muted">汁物</span>
                    <span>{d.soup}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {canRequest && isCurrentlyAdmitted ? (
        <section
          id="discharge"
          className="card resident-section"
          style={{ borderColor: "var(--danger-border)" }}
        >
          <h2 style={{ color: "var(--danger)" }}>退所・死去の手続き</h2>
          <details className="fold" style={{ marginBottom: 0 }}>
            <summary>退所・死去の手続きをする（承認なしで、すぐ食事が止まります）</summary>
            <DischargeForm
              residentId={resident.id}
              residentName={resident.name}
              today={today}
              now={now.toISOString()}
              deadline={deadline}
              serveTimes={serveTimes}
            />
          </details>
        </section>
      ) : null}
    </div>
  );
}
