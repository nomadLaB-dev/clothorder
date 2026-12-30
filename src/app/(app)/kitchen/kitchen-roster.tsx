"use client";

import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { ALLERGY_STATUS_LABELS } from "@/lib/diet/describe";
import { MEAL_LABELS, MEAL_SLOTS, type MealSlot } from "@/lib/diet/labels";
import { formatFloor, formatRoom } from "@/lib/diet/rooms";
import { groupByFloor, sortRoster } from "@/lib/meals/floors";
import type { PlatingRosterRow, PlatingSlotInfo } from "@/lib/meals/queries";
import { focusedMealSlots, kitchenHref, type MealFocus, type RosterSort } from "./kitchen-url";

type RosterFilter = "all" | "allergy" | "unconfirmed" | "restriction" | "cancelled" | "diff" | "issue";

function SlotCell({
  info,
  highlightDiff,
}: {
  info: PlatingSlotInfo | undefined;
  highlightDiff: boolean;
}) {
  if (!info) return <span className="muted">—</span>;
  if (info.cancelled) {
    return (
      <div className="roster-slot">
        <span className="badge off">欠食</span>
      </div>
    );
  }
  if (info.issue) {
    return (
      <div className="roster-slot">
        <span className="badge danger">食箋不完全</span>
      </div>
    );
  }
  return (
    <div className={`roster-slot${highlightDiff ? " roster-slot-diff" : ""}`}>
      <div>
        <span className="swatch" style={{ background: info.stapleColor }}>
          {info.staple}
        </span>
      </div>
      <div>
        <span>{info.side}</span>
        <span className="muted"> ／ {info.soup}</span>
      </div>
    </div>
  );
}

/** 個別ビュー用: 主食・副食・汁物を別々のセルに分けて表示する（3 列ぶん）。 */
function SplitSlotCells({
  info,
  highlightDiff,
}: {
  info: PlatingSlotInfo | undefined;
  highlightDiff: boolean;
}) {
  if (!info || info.cancelled || info.issue) {
    return (
      <td colSpan={3}>
        {!info ? (
          <span className="muted">—</span>
        ) : info.cancelled ? (
          <span className="badge off">欠食</span>
        ) : (
          <span className="badge danger">食箋不完全</span>
        )}
      </td>
    );
  }
  return (
    <>
      <td>
        <div className={highlightDiff ? "roster-slot-diff" : undefined}>
          <span className="swatch" style={{ background: info.stapleColor }}>
            {info.staple}
          </span>
        </div>
      </td>
      <td>{info.side}</td>
      <td>{info.soup}</td>
    </>
  );
}

export function KitchenRoster({
  rows,
  slotFocus,
  sort,
  hrefDate,
}: {
  rows: PlatingRosterRow[];
  slotFocus: MealFocus;
  /** 一覧の並び順。"room" は部屋順、"floor" は階ごと（階の見出し行を挟む） */
  sort: RosterSort;
  /** 並び順の切り替えリンクに使う日付。今日なら null（URL に日付を付けない） */
  hrefDate: string | null;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<RosterFilter>("all");

  const counts = useMemo(
    () => ({
      all: rows.length,
      allergy: rows.filter((r) => r.allergyStatus === "present").length,
      unconfirmed: rows.filter((r) => r.allergyStatus === "unconfirmed").length,
      restriction: rows.filter((r) => r.restrictions.length > 0).length,
      cancelled: rows.filter((r) => r.hasCancelled).length,
      diff: rows.filter((r) => r.hasMealDiff).length,
      issue: rows.filter((r) => r.hasIssue).length,
    }),
    [rows],
  );

  const visibleSlots: readonly MealSlot[] = focusedMealSlots(slotFocus);
  const showSnack = slotFocus === "snack";
  // 全食以外は横幅に余裕があるので、主食・副食・汁物／食札特記・食具を列に分けて見やすくする
  const split = slotFocus !== "all";
  // おやつは食札も食具も使わないので、食札特記・食具の列は出さない（それ以外のビューでは必要）
  const showCardCols = !showSnack;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "allergy" && r.allergyStatus !== "present") return false;
      if (filter === "unconfirmed" && r.allergyStatus !== "unconfirmed") return false;
      if (filter === "restriction" && r.restrictions.length === 0) return false;
      if (filter === "cancelled" && !r.hasCancelled) return false;
      if (filter === "diff" && !r.hasMealDiff) return false;
      if (filter === "issue" && !r.hasIssue) return false;

      if (!q) return true;
      const haystack = [
        formatRoom(r.room),
        formatFloor(r.floor),
        r.name,
        r.furigana ?? "",
        r.allergens.join(" "),
        r.allergyNote ?? "",
        r.restrictions.join(" "),
        // 見えていない列の文言で当たらないよう、表示している列だけを対象にする
        showCardCols ? (r.cardNote ?? "") : "",
        showCardCols ? r.utensils.join(" ") : "",
        ...MEAL_SLOTS.map((s) => {
          const m = r.meals[s];
          return m ? `${m.staple} ${m.side} ${m.soup}` : "";
        }),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, filter, query, showCardCols]);

  // 絞り込みのあとで並べる。階別のときは、階ごとに分けて見出し行を挟む
  const ordered = useMemo(() => sortRoster(filtered, "room"), [filtered]);
  const floorGroups = useMemo(() => (sort === "floor" ? groupByFloor(filtered) : []), [filtered, sort]);

  // 表の列数（階の見出し行の colSpan）。見出し行（thead）の列と、同じ数え方にする
  const slotCols = split ? 3 * visibleSlots.length : visibleSlots.length;
  const cardCols = showCardCols ? (split ? 2 : 1) : 0;
  const columnCount = 3 + slotCols + (showSnack ? 1 : 0) + cardCols;

  // 利用者 1 人ぶんの行（部屋順・階別のどちらからも使う）
  const renderRow = (row: PlatingRosterRow) => {
    const rowClass = row.hasIssue
      ? "row-danger"
      : row.allergyStatus === "unconfirmed"
        ? "row-warn"
        : undefined;
    return (
      <tr key={row.residentId} className={rowClass}>
        <td className="col-nowrap num">
          <strong>{row.room ?? "—"}</strong>
          {row.floor !== null ? <span className="muted">（{formatFloor(row.floor)}）</span> : null}
        </td>
        <td className="col-nowrap">
          <Link className="link" href={`/residents/${row.residentId}`}>
            {row.name}
          </Link>
          {row.hasMealDiff ? (
            <div>
              <span className="badge info">食事違い</span>
            </div>
          ) : null}
        </td>
        <td>
          <div className="tags">
            {row.allergyStatus === "present" ? (
              row.allergens.map((name) => (
                <span className="badge danger" key={name}>
                  {name}
                </span>
              ))
            ) : row.allergyStatus === "unconfirmed" ? (
              <span className="badge warn">
                アレルギー{ALLERGY_STATUS_LABELS.unconfirmed}
              </span>
            ) : null}
            {row.restrictions.map((r) => (
              <span className="badge" key={r}>
                {r}
              </span>
            ))}
            {row.allergyStatus === "none" && row.restrictions.length === 0 ? (
              <span className="muted">—</span>
            ) : null}
          </div>
          {row.allergyNote ? (
            <div className="muted" style={{ fontSize: "0.78rem", marginTop: "0.2rem" }}>
              {row.allergyNote}
            </div>
          ) : null}
        </td>
        {visibleSlots.map((slot) =>
          split ? (
            <SplitSlotCells
              key={slot}
              info={row.meals[slot]}
              highlightDiff={row.hasMealDiff}
            />
          ) : (
            <td key={slot}>
              <SlotCell info={row.meals[slot]} highlightDiff={row.hasMealDiff} />
            </td>
          ),
        )}
        {showSnack ? (
          <td className="col-nowrap">
            {row.snack ? (
              <span className="badge ok">あり</span>
            ) : (
              <span className="muted">なし</span>
            )}
          </td>
        ) : null}
        {showCardCols ? (
          split ? (
            <>
              <td>
                {row.cardNote ? (
                  <span style={{ color: "var(--danger)", fontWeight: 700 }}>
                    {row.cardNote}
                  </span>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
              <td>
                {row.utensils.length > 0 ? (
                  row.utensils.join("・")
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
            </>
          ) : (
            <td>
              {row.cardNote ? (
                <div style={{ color: "var(--danger)", fontWeight: 700, fontSize: "0.84rem" }}>
                  {row.cardNote}
                </div>
              ) : null}
              {row.utensils.length > 0 ? (
                <div className="muted" style={{ fontSize: "0.8rem" }}>
                  {row.utensils.join("・")}
                </div>
              ) : null}
              {!row.cardNote && row.utensils.length === 0 ? (
                <span className="muted">—</span>
              ) : null}
            </td>
          )
        ) : null}
      </tr>
    );
  };

  // スマホ表示用の 1 人ぶんカード（部屋順・階別のどちらからも使う）
  const renderMobileCard = (row: PlatingRosterRow) => {
    const slotCancelled = !showSnack && visibleSlots.some((s) => row.meals[s]?.cancelled);
    const slotIssue = !showSnack && visibleSlots.some((s) => Boolean(row.meals[s]?.issue));
    const cardState = row.hasIssue
      ? " is-danger"
      : row.allergyStatus === "unconfirmed"
        ? " is-warn"
        : "";
    const hasAllergy =
      row.allergyStatus === "present" ||
      row.allergyStatus === "unconfirmed" ||
      Boolean(row.allergyNote);
    const showRestrictions = row.restrictions.length > 0;

    return (
      <article key={row.residentId} className={`mobile-card${cardState}`}>
        <div className="mobile-card-head">
          <div className="mobile-card-title">
            <span className="num" style={{ marginRight: "0.4rem" }}>
              {row.room ?? "—"}
              {row.floor !== null ? (
                <span className="muted" style={{ fontWeight: 500, fontSize: "0.84rem" }}>
                  （{formatFloor(row.floor)}）
                </span>
              ) : null}
            </span>
            <Link className="link" href={`/residents/${row.residentId}`}>
              {row.name}
            </Link>
          </div>
          <div className="tags">
            {slotIssue ? <span className="badge danger">食箋不完全</span> : null}
            {slotCancelled ? <span className="badge off">欠食</span> : null}
            {!showSnack && row.hasMealDiff ? <span className="badge info">食事違い</span> : null}
          </div>
        </div>

        {hasAllergy || showRestrictions ? (
          <div className="mobile-card-row">
            <div className="tags">
              {row.allergyStatus === "present" ? (
                row.allergens.map((name) => (
                  <span className="badge danger" key={name}>
                    {name}
                  </span>
                ))
              ) : row.allergyStatus === "unconfirmed" ? (
                <span className="badge warn">
                  アレルギー{ALLERGY_STATUS_LABELS.unconfirmed}
                </span>
              ) : null}
              {row.restrictions.map((r) => (
                <span className="badge" key={r}>
                  {r}
                </span>
              ))}
            </div>
            {row.allergyNote ? <div className="mobile-card-meta">{row.allergyNote}</div> : null}
          </div>
        ) : null}

        {showSnack ? (
          <div className="mobile-card-row">
            <span className="muted">おやつ</span>
            {row.snack ? (
              <span className="badge ok">あり</span>
            ) : (
              <span className="muted">なし</span>
            )}
          </div>
        ) : (
          <div
            className="mobile-card-grid"
            style={visibleSlots.length === 1 ? { gridTemplateColumns: "1fr" } : undefined}
          >
            {visibleSlots.map((slot) => (
              <div className="mobile-card-kv" key={slot}>
                <span className="muted">{MEAL_LABELS[slot]}食</span>
                <SlotCell info={row.meals[slot]} highlightDiff={row.hasMealDiff} />
              </div>
            ))}
          </div>
        )}

        {showCardCols && row.cardNote ? (
          <div className="mobile-card-kv">
            <span className="muted">食札特記</span>
            <span style={{ color: "var(--danger)", fontWeight: 700 }}>{row.cardNote}</span>
          </div>
        ) : null}

        {showCardCols && row.utensils.length > 0 ? (
          <div className="mobile-card-kv">
            <span className="muted">食具</span>
            <span>{row.utensils.join("・")}</span>
          </div>
        ) : null}
      </article>
    );
  };

  return (
    <section className="card stack-sm">
      <div className="page-head">
        <div>
          <h2>本日の配膳・食箋一覧（{sort === "floor" ? "階別" : "部屋順"}）</h2>
          <p className="page-subtitle">
            {showSnack
              ? "おやつの配膳時の個別確認用です。アレルギー・制限と、おやつの あり／なし を確認できます。"
              : "盛り付け・配膳時の個別確認用です。アレルギー・制限・欠食・食札特記をまとめて確認できます。"}
          </p>
        </div>
        <div className="row" style={{ gap: "0.75rem", alignItems: "center" }}>
          <nav className="tabs" aria-label="一覧の並び順">
            <Link
              href={kitchenHref(hrefDate, slotFocus, "room")}
              scroll={false}
              aria-current={sort === "room" ? "page" : undefined}
            >
              部屋順
            </Link>
            <Link
              href={kitchenHref(hrefDate, slotFocus, "floor")}
              scroll={false}
              aria-current={sort === "floor" ? "page" : undefined}
            >
              階別
            </Link>
          </nav>
          <span className="badge info num">
            表示 {filtered.length} / {rows.length} 人
          </span>
        </div>
      </div>

      <div className="filter-bar">
        <div className="row" style={{ gap: "0.5rem" }}>
          <input
            type="search"
            className="filter-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="部屋・氏名・食形態・アレルゲンで絞り込み…"
            aria-label="配膳一覧を絞り込み"
          />
        </div>

        <div className="filter-chips" role="group" aria-label="条件フィルター">
          <button
            type="button"
            className="filter-chip"
            aria-pressed={filter === "all"}
            onClick={() => setFilter("all")}
          >
            すべて（{counts.all}）
          </button>
          <button
            type="button"
            className="filter-chip"
            aria-pressed={filter === "allergy"}
            onClick={() => setFilter("allergy")}
          >
            アレルギーあり（{counts.allergy}）
          </button>
          {counts.unconfirmed > 0 ? (
            <button
              type="button"
              className="filter-chip"
              aria-pressed={filter === "unconfirmed"}
              onClick={() => setFilter("unconfirmed")}
            >
              未確認（{counts.unconfirmed}）
            </button>
          ) : null}
          {counts.restriction > 0 ? (
            <button
              type="button"
              className="filter-chip"
              aria-pressed={filter === "restriction"}
              onClick={() => setFilter("restriction")}
            >
              制限あり（{counts.restriction}）
            </button>
          ) : null}
          {counts.cancelled > 0 ? (
            <button
              type="button"
              className="filter-chip"
              aria-pressed={filter === "cancelled"}
              onClick={() => setFilter("cancelled")}
            >
              欠食あり（{counts.cancelled}）
            </button>
          ) : null}
          {counts.diff > 0 ? (
            <button
              type="button"
              className="filter-chip"
              aria-pressed={filter === "diff"}
              onClick={() => setFilter("diff")}
            >
              食事違い（{counts.diff}）
            </button>
          ) : null}
          {counts.issue > 0 ? (
            <button
              type="button"
              className="filter-chip"
              aria-pressed={filter === "issue"}
              onClick={() => setFilter("issue")}
            >
              食箋不完全（{counts.issue}）
            </button>
          ) : null}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          {rows.length === 0
            ? "この日の配膳対象者はいません。"
            : "条件に一致する利用者はいません。"}
        </p>
      ) : (
        <>
          <div className="table-wrap grow desktop-only">
            <table className="table">
              <thead>
                <tr>
                  <th className="col-nowrap">部屋</th>
                  <th className="col-nowrap">氏名</th>
                  <th>アレルギー・制限</th>
                  {split
                    ? visibleSlots.length > 0 && (
                        <>
                          <th>主食</th>
                          <th>副食</th>
                          <th>汁物</th>
                        </>
                      )
                    : visibleSlots.map((slot) => <th key={slot}>{MEAL_LABELS[slot]}食</th>)}
                  {showSnack ? <th className="col-nowrap">おやつ</th> : null}
                  {showCardCols ? (
                    split ? (
                      <>
                        <th>食札特記</th>
                        <th>食具</th>
                      </>
                    ) : (
                      <th>食札特記・食具</th>
                    )
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {sort === "floor"
                  ? floorGroups.map((group) => (
                      <Fragment key={group.floor ?? "none"}>
                        <tr className="roster-floor-row">
                          <th scope="colgroup" colSpan={columnCount}>
                            {group.floor === null ? "階なし" : formatFloor(group.floor)}
                            <span className="muted num">（{group.rows.length} 人）</span>
                          </th>
                        </tr>
                        {group.rows.map(renderRow)}
                      </Fragment>
                    ))
                  : ordered.map(renderRow)}
              </tbody>
            </table>
          </div>

          <div className="mobile-card-list mobile-only">
            {sort === "floor"
              ? floorGroups.map((group) => (
                  <Fragment key={group.floor ?? "none"}>
                    <div className="mobile-floor-heading">
                      {group.floor === null ? "階なし" : formatFloor(group.floor)}
                      <span className="muted num">（{group.rows.length} 人）</span>
                    </div>
                    {group.rows.map(renderMobileCard)}
                  </Fragment>
                ))
              : ordered.map(renderMobileCard)}
          </div>
        </>
      )}
    </section>
  );
}
