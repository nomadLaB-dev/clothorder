"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { AllergyStatus } from "@/lib/diet/describe";
import type { ResidencyStatus } from "@/lib/diet/queries";
import { formatFloor, formatRoom } from "@/lib/diet/rooms";

export interface ResidentRowItem {
  id: string;
  name: string;
  /** 検食の行（入所者ではない） */
  isTasting: boolean;
  furigana: string | null;
  room: number | null;
  floor: number | null;
  ageLabel: string;
  status: ResidencyStatus;
  statusLabel: string;
  inactive: boolean;
  staple: string | null;
  stapleColor: string | null;
  side: string | null;
  soup: string | null;
  snack: boolean | null;
  utensils: string[];
  restrictions: string[];
  allergyStatus: AllergyStatus;
  allergyStatusLabel: string;
  allergenNames: string[];
  cardNote: string | null;
  hasMealOverrides: boolean;
}

type FilterKey = "all" | "allergy_present" | "allergy_unconfirmed" | "meal_overrides";

export function ResidentsTable({ rows }: { rows: ResidentRowItem[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");

  const counts = useMemo(
    () => ({
      all: rows.length,
      allergy_present: rows.filter((r) => r.allergyStatus === "present").length,
      allergy_unconfirmed: rows.filter((r) => r.allergyStatus === "unconfirmed").length,
      meal_overrides: rows.filter((r) => r.hasMealOverrides).length,
    }),
    [rows],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "allergy_present" && r.allergyStatus !== "present") return false;
      if (filter === "allergy_unconfirmed" && r.allergyStatus !== "unconfirmed") return false;
      if (filter === "meal_overrides" && !r.hasMealOverrides) return false;

      if (!q) return true;
      const haystack = [
        r.name,
        r.furigana ?? "",
        formatRoom(r.room),
        formatFloor(r.floor),
        r.cardNote ?? "",
        ...r.allergenNames,
        ...r.restrictions,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, query, filter]);

  const chips: Array<{ key: FilterKey; label: string; count: number }> = [
    { key: "all", label: "すべて", count: counts.all },
    { key: "allergy_present", label: "アレルギーあり", count: counts.allergy_present },
    { key: "allergy_unconfirmed", label: "未確認", count: counts.allergy_unconfirmed },
    { key: "meal_overrides", label: "食事違い", count: counts.meal_overrides },
  ];

  const isFiltered = query.trim() !== "" || filter !== "all";

  if (rows.length === 0) {
    return (
      <div className="card">
        <p className="muted" style={{ margin: 0 }}>
          利用者はまだ登録されていません。
        </p>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="filter-bar">
        <div className="row" style={{ flex: "1 1 auto" }}>
          <input
            type="search"
            className="filter-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="氏名・ふりがな・部屋番号・アレルゲンで検索…"
            aria-label="利用者を検索"
          />
          <div className="filter-chips" role="group" aria-label="条件で絞り込み">
            {chips.map((c) => (
              <button
                key={c.key}
                type="button"
                className="filter-chip"
                aria-pressed={filter === c.key}
                onClick={() => setFilter(c.key)}
              >
                {c.label}（{c.count}）
              </button>
            ))}
          </div>
        </div>
        <span className="muted num" style={{ fontSize: "0.85rem" }}>
          表示: <strong>{filtered.length}</strong> / {rows.length} 人
        </span>
      </div>

      <div className="card table-wrap sticky-head" style={{ padding: 0 }}>
        {filtered.length === 0 ? (
          <div style={{ padding: "1.5rem", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
            <p className="muted" style={{ margin: 0 }}>
              条件に合う利用者が見つかりませんでした。
            </p>
            {isFiltered ? (
              <button
                type="button"
                className="button secondary small"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
              >
                絞り込みを解除
              </button>
            ) : null}
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th className="col-nowrap">部屋</th>
                <th className="col-nowrap">氏名</th>
                <th className="col-nowrap col-num">年齢</th>
                <th className="col-nowrap">状態</th>
                <th className="col-nowrap">主食</th>
                <th className="col-nowrap">副食</th>
                <th className="col-nowrap">汁物</th>
                <th className="col-nowrap">おやつ</th>
                <th>食具</th>
                <th>制限</th>
                <th>アレルギー</th>
                <th>特記</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className={r.inactive ? "inactive" : undefined}>
                  <td className="col-nowrap num">
                    <strong>{r.room ?? "—"}</strong>
                    {r.floor !== null ? <span className="muted">（{formatFloor(r.floor)}）</span> : null}
                  </td>
                  <td className="col-nowrap">
                    <div>
                      <Link className="link" href={`/residents/${r.id}`}>
                        {r.name}
                      </Link>
                      {r.isTasting ? <span className="badge info" style={{ marginLeft: "0.4rem" }}>入所者数に含めない</span> : null}
                    </div>
                    {r.furigana ? (
                      <div className="muted" style={{ fontSize: "0.75rem" }}>
                        {r.furigana}
                      </div>
                    ) : null}
                    {r.hasMealOverrides ? (
                      <div style={{ marginTop: "0.2rem" }}>
                        <span className="badge info">食事違いあり</span>
                      </div>
                    ) : null}
                  </td>
                  <td className="col-nowrap col-num">{r.ageLabel}</td>
                  <td className="col-nowrap">
                    <span
                      className={
                        r.status === "resident" ? "badge ok" : r.status === "pending" || r.status === "upcoming" ? "badge warn" : "badge off"
                      }
                    >
                      {r.statusLabel}
                    </span>
                  </td>
                  <td className="col-nowrap">
                    {r.staple ? (
                      <span className="swatch" style={{ background: r.stapleColor ?? "#ffffff" }}>
                        {r.staple}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="col-nowrap">{r.side ?? "—"}</td>
                  <td className="col-nowrap">{r.soup ?? "—"}</td>
                  <td className="col-nowrap">{r.snack === null ? "—" : r.snack ? "あり" : "なし"}</td>
                  <td>{r.utensils.length > 0 ? r.utensils.join("・") : "—"}</td>
                  <td>
                    <div className="tags">
                      {r.restrictions.map((item) => (
                        <span className="badge" key={item}>
                          {item}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <div className="tags">
                      {r.allergyStatus === "present" ? (
                        r.allergenNames.map((n) => (
                          <span className="badge danger" key={n}>
                            {n}
                          </span>
                        ))
                      ) : (
                        <span className={r.allergyStatus === "unconfirmed" ? "badge warn" : "badge off"}>
                          {r.allergyStatusLabel}
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={{ minWidth: "8rem" }}>{r.cardNote ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
