import Link from "next/link";
import { requireAuth } from "@/lib/auth/profile";
import { addDays, parseDateOr, toJstDateString } from "@/lib/dates/jst";
import { dateLabel } from "@/lib/dates/label";
import { MEAL_LABELS } from "@/lib/diet/labels";
import { formatFloor } from "@/lib/diet/rooms";
import { countSnackByFloor } from "@/lib/meals/floors";
import { buildKitchenNotices, pickUnconfirmedResidents, residentLabel } from "@/lib/meals/kitchen-notices";
import { loadDayPlatingRoster, loadDaySummary } from "@/lib/meals/queries";
import { KitchenRoster } from "./kitchen-roster";
import { KitchenStickyHead } from "./kitchen-sticky-head";
import { KitchenToolbar } from "./kitchen-toolbar";
import { focusedMealSlots, kitchenHref, MEAL_TABS, parseMealFocus, parseRosterSort } from "./kitchen-url";
import { termsFor } from "@/lib/terms/terms";
import { PageTitle } from "../page-title";

const fmt = (n: number) => n.toLocaleString("ja-JP");

function tabLabel(tab: (typeof MEAL_TABS)[number]): string {
  if (tab === "all") return "全食";
  if (tab === "snack") return "おやつ";
  return `${MEAL_LABELS[tab]}食`;
}

export default async function KitchenPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; meal?: string; sort?: string }>;
}) {
  const auth = await requireAuth();
  const terms = termsFor(auth.profile.role);

  const today = toJstDateString();
  const { date: dateParam, meal: mealParam, sort: sortParam } = await searchParams;
  const date = parseDateOr(dateParam, today);
  const focus = parseMealFocus(mealParam);
  const sort = parseRosterSort(sortParam);
  const visibleMeals = focusedMealSlots(focus);

  const [day, roster] = await Promise.all([loadDaySummary(date), loadDayPlatingRoster(date)]);
  const issues = Math.max(0, ...visibleMeals.map((m) => day.meals[m].issues));
  const isToday = date === today;
  const allergyCount = roster.filter((r) => r.allergyStatus === "present").length;
  const unconfirmed = pickUnconfirmedResidents(roster);
  // おやつの階ごとの内訳（合計は DB の集計 day.snack。内訳は、同じ日の一覧から数える）
  const snackByFloor = countSnackByFloor(roster);
  const snackByFloorTotal = snackByFloor.reduce((sum, f) => sum + f.count, 0);
  // 先頭の注意（画面のバナーと、PDF の注意で、同じ文言を使う）
  const notices = buildKitchenNotices({ date, today, issues, unconfirmed });

  return (
    <div className="stack">
      <KitchenStickyHead>
        <div className="page-head">
          <div className="page-head-title">
            <PageTitle tip={<>その日に何を何食出すか（フロアは分けず合計集計）と、配膳用の利用者別食箋一覧です。</>}>{terms.instruction} — {dateLabel(date)}</PageTitle>
          </div>
          <KitchenToolbar
            date={date}
            prevDate={addDays(date, -1)}
            nextDate={addDays(date, 1)}
            isToday={isToday}
            meal={focus}
            sort={sort}
          />
        </div>

        <nav className="tabs" aria-label="食事の切り替え">
          {MEAL_TABS.map((tab) => (
            <Link
              key={tab}
              href={kitchenHref(date === today ? null : date, tab, sort)}
              aria-current={focus === tab ? "page" : undefined}
            >
              {tabLabel(tab)}
            </Link>
          ))}
        </nav>
      </KitchenStickyHead>

      {notices.map((n) => (
        <div key={n.tone} className={`banner ${n.tone}`} role={n.tone === "error" ? "alert" : "status"}>
          <p style={{ margin: 0 }}>{n.text}</p>
          {n.residents && n.residents.length > 0 ? (
            <div className="tags" style={{ marginTop: "0.4rem" }}>
              {n.residents.map((r) => (
                <Link key={r.id} className="badge warn" href={`/residents/${r.id}`}>
                  {residentLabel(r)}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      ))}

      <div className={focus === "all" ? "meal-grid" : "meal-grid meal-grid-single"}>
        {focus === "snack" ? (
          <section className="card meal-card">
            <div className="meal-card-head">
              <div>
                <h2 className="meal-card-title">おやつ</h2>
                <p className="muted num" style={{ margin: "0.2rem 0 0", fontSize: "0.84rem" }}>
                  1 日 1 回
                </p>
              </div>
              <div className="big-number" style={{ justifyContent: "flex-end" }}>
                <span className="big">{day.snack}</span>
                <span className="unit">食</span>
              </div>
            </div>

            <div>
              <h3>階ごと</h3>
              {snackByFloor.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>—</p>
              ) : (
                <ul className="lines">
                  {snackByFloor.map((f) => (
                    <li key={f.floor ?? "none"}>
                      <span>{f.floor === null ? "階なし" : formatFloor(f.floor)}</span>
                      <span className="num">
                        <strong>{f.count}</strong> 食
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {snackByFloorTotal !== day.snack ? (
                <p className="muted" style={{ margin: "0.4rem 0 0", fontSize: "0.8rem" }}>
                  ※ 階ごとの合計（{snackByFloorTotal} 食）が、おやつの合計と合いません。画面を読み込み直してください。
                </p>
              ) : null}
            </div>
          </section>
        ) : null}
        {visibleMeals.map((meal) => {
          const m = day.meals[meal];
          return (
            <section className="card meal-card" key={meal}>
              <div className="meal-card-head">
                <div>
                  <h2 className="meal-card-title">{MEAL_LABELS[meal]}食</h2>
                  <p className="muted num" style={{ margin: "0.2rem 0 0", fontSize: "0.84rem" }}>
                    提供 {m.served} 食（検食を含む）
                  </p>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div className="big-number" style={{ justifyContent: "flex-end" }}>
                    <span className="big">{m.cook}</span>
                    <span className="unit">食調理</span>
                  </div>
                  {m.cancelled > 0 ? (
                    <span className="badge warn num" style={{ marginTop: "0.25rem" }}>
                      欠食 {m.cancelled} 人
                    </span>
                  ) : null}
                </div>
              </div>

              <div>
                <h3>主食</h3>
                {m.staples.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>—</p>
                ) : (
                  <ul className="lines">
                    {m.staples.map((s) => (
                      <li key={s.label}>
                        <span className="swatch" style={{ background: s.color }}>
                          {s.label}
                        </span>
                        <span className="num">
                          <strong>{s.count}</strong> 食
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rice-box">
                <h3>炊飯量（炊飯前の米と、水）</h3>
                {m.rice.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>—</p>
                ) : (
                  <ul className="lines">
                    {m.rice.map((r) => (
                      <li key={r.cookingName}>
                        <span>
                          <strong>{r.cookingName}</strong>
                        </span>
                        <span className="num">
                          <strong className="grams">{fmt(r.grams)} g</strong>
                          <span className="muted" style={{ fontSize: "0.82rem" }}>
                            （約 {r.go} 合）
                          </span>
                          {r.waterMl !== null ? (
                            <div>
                              <span className="muted" style={{ fontSize: "0.82rem" }}>
                                水{" "}
                              </span>
                              <strong className="grams">{fmt(r.waterMl)} ml</strong>
                            </div>
                          ) : (
                            <div className="muted" style={{ fontSize: "0.82rem" }}>
                              水 未設定
                            </div>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3>副食</h3>
                {m.sides.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>—</p>
                ) : (
                  <ul className="lines">
                    {m.sides.map((s) => (
                      <li key={s.name}>
                        <span>{s.name}</span>
                        <span className="num">
                          <strong>{s.count}</strong> 食
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3>汁物</h3>
                {m.soups.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>—</p>
                ) : (
                  <ul className="lines">
                    {m.soups.map((s) => (
                      <li key={s.name}>
                        <span>{s.name}</span>
                        <span className="num">
                          <strong>{s.count}</strong> 食
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          );
        })}
      </div>

      <section className="card row" style={{ justifyContent: "space-between" }}>
        <div className="row" style={{ gap: "1.25rem" }}>
          <span className="muted num" style={{ fontSize: "0.88rem" }}>
            配膳対象 {roster.length} 人 ／ アレルギーあり{" "}
            <strong style={{ color: allergyCount > 0 ? "var(--danger)" : "inherit" }}>
              {allergyCount}
            </strong>{" "}
            人
          </span>
        </div>
      </section>

      <KitchenRoster rows={roster} slotFocus={focus} sort={sort} hrefDate={date === today ? null : date} />
    </div>
  );
}
