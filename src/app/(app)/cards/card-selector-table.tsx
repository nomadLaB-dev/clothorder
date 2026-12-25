"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useTerms } from "../terms-context";
import type { CardCell } from "@/lib/cards/content";
import { DEFAULT_TEMPLATE_ID, LAYOUT_LABELS, perSheet, TEMPLATES, type CardLayout } from "@/lib/cards/templates";

export interface CardRowItem {
  id: string;
  room: number | null;
  name: string;
  status: "never" | "changed" | "same";
  sinceLabel: string;
  lastPrintedLabel: string;
  staple: CardCell;
  side: CardCell;
  soup: CardCell;
  note: string | null;
  issue: string | null;
  issueLabel: string | null;
}

const STATUS_BADGE: Record<"never" | "changed", { label: string; className: string }> = {
  never: { label: "未印刷", className: "badge info" },
  changed: { label: "内容が変わる", className: "badge warn" },
};

function CardContentSwatches({ item }: { item: CardRowItem }) {
  const terms = useTerms();
  if (item.issue) {
    return (
      <span
        className="error"
        style={{ display: "inline-block", margin: 0, padding: "0.25rem 0.55rem", fontSize: "0.85rem" }}
      >
        食箋が不完全です（{item.issueLabel ?? item.issue}）。{terms.request}を確認してください。
      </span>
    );
  }
  return (
    <div className="tags">
      <span className="swatch" style={{ background: item.staple.color }} title={`主食：${item.staple.label}`}>
        {item.staple.label}
      </span>
      <span className="swatch" style={{ background: item.side.color }} title={`副食：${item.side.label}`}>
        {item.side.label}
      </span>
      <span className="swatch" style={{ background: item.soup.color }} title={`汁物：${item.soup.label}`}>
        {item.soup.label}
      </span>
    </div>
  );
}

/** 食札の選択一覧と、右側の印刷設定パネル（GET /cards/print を送信する）。 */
export function CardSelectorTable({
  from,
  needs,
  same,
  dateCard,
}: {
  from: string;
  needs: CardRowItem[];
  same: CardRowItem[];
  /** 右の列の先頭に置く、「いつから使う札か」のカード */
  dateCard?: React.ReactNode;
}) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(needs.filter((e) => !e.issue).map((e) => e.id)),
  );
  const [layout, setLayout] = useState<CardLayout>("three");
  const [templateId, setTemplateId] = useState<string>(DEFAULT_TEMPLATE_ID);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // ページ右上（「調理指示へ」の左隣）に、選択中の枚数と「印刷の設定を開く」を出すための差し込み先
  const headerSlot = useSyncExternalStore(
    () => () => {},
    () => document.getElementById("card-print-slot"),
    () => null,
  );

  // Esc で、印刷の設定を閉じる
  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSettingsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settingsOpen]);

  const printableNeeds = needs.filter((e) => !e.issue);
  const printableSame = same.filter((e) => !e.issue);

  const selectedNeedsCount = printableNeeds.filter((e) => selectedIds.has(e.id)).length;
  const selectedSameCount = printableSame.filter((e) => selectedIds.has(e.id)).length;
  const totalSelected = selectedNeedsCount + selectedSameCount;

  const allNeedsSelected = printableNeeds.length > 0 && selectedNeedsCount === printableNeeds.length;
  const allSameSelected = printableSame.length > 0 && selectedSameCount === printableSame.length;

  const activeTemplate = TEMPLATES.find((t) => t.id === templateId) ?? TEMPLATES[0];
  const cardsPerSheet = perSheet(activeTemplate);
  const estimatedSheets = totalSelected > 0 ? Math.ceil(totalSelected / cardsPerSheet) : 0;

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllNeeds() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const item of printableNeeds) next.add(item.id);
      return next;
    });
  }

  function clearNeeds() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const item of printableNeeds) next.delete(item.id);
      return next;
    });
  }

  function selectAllSame() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const item of printableSame) next.add(item.id);
      return next;
    });
  }

  function clearSame() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const item of printableSame) next.delete(item.id);
      return next;
    });
  }

  function clearAll() {
    setSelectedIds(new Set());
  }

  return (
    <form method="get" action="/cards/print" className="split-layout cards-columns">
      <input type="hidden" name="date" value={from} />

      <div className="stack">
        <section className="card stack">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.75rem",
              flexWrap: "wrap",
            }}
          >
            <h2 style={{ margin: 0 }}>刷り直しが必要な札（{needs.length} 枚）</h2>
            {printableNeeds.length > 0 ? (
              <div className="btn-group">
                <button
                  className="button small secondary"
                  type="button"
                  onClick={selectAllNeeds}
                  disabled={allNeedsSelected}
                >
                  すべて選択
                </button>
                <button
                  className="button small secondary"
                  type="button"
                  onClick={clearNeeds}
                  disabled={selectedNeedsCount === 0}
                >
                  選択解除
                </button>
              </div>
            ) : null}
          </div>

          {needs.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              いま、刷り直しが必要な札は、ありません。
            </p>
          ) : (
            <div className="table-wrap sticky-head">
              <table className="table">
                <thead>
                  <tr>
                    <th className="col-nowrap">
                      <input
                        type="checkbox"
                        checked={allNeedsSelected}
                        disabled={printableNeeds.length === 0}
                        onChange={(e) => (e.target.checked ? selectAllNeeds() : clearNeeds())}
                        aria-label="刷り直しが必要な札をすべて選択"
                      />
                    </th>
                    <th className="col-nowrap">部屋</th>
                    <th className="col-nowrap">氏名</th>
                    <th className="col-nowrap">状態</th>
                    <th className="col-nowrap">いつから</th>
                    <th>札の内容（主食 ／ 副食 ／ 汁物）</th>
                    <th>特記</th>
                  </tr>
                </thead>
                <tbody>
                  {needs.map((item) => {
                    const blocked = Boolean(item.issue);
                    const badge = item.status === "changed" ? STATUS_BADGE.changed : STATUS_BADGE.never;
                    return (
                      <tr key={item.id} className={blocked ? "row-danger" : undefined}>
                        <td className="col-nowrap">
                          <input
                            type="checkbox"
                            name="id"
                            value={item.id}
                            checked={!blocked && selectedIds.has(item.id)}
                            disabled={blocked}
                            onChange={() => toggleOne(item.id)}
                            aria-label={`${item.name} さんの札を刷る`}
                          />
                        </td>
                        <td className="col-nowrap">{item.room ?? "—"}</td>
                        <td className="col-nowrap">
                          <strong>{item.name}</strong>
                        </td>
                        <td className="col-nowrap">
                          <span className={badge.className}>{badge.label}</span>
                        </td>
                        <td className="col-nowrap">{item.sinceLabel}</td>
                        <td>
                          <CardContentSwatches item={item} />
                        </td>
                        <td style={{ fontSize: "0.9rem" }}>{item.note ?? ""}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {same.length > 0 ? (
          <details className="card fold" style={{ marginBottom: 0 }}>
            <summary>
              刷り直し不要の札（{same.length} 枚）
              {selectedSameCount > 0 ? (
                <span className="badge info" style={{ marginLeft: "0.5rem" }}>
                  {selectedSameCount} 枚選択中
                </span>
              ) : null}
              <span className="muted" style={{ fontWeight: 400, marginLeft: "0.5rem" }}>
                破れたときなどは、ここから選んで刷れます
              </span>
            </summary>
            <div className="stack" style={{ marginTop: "0.75rem" }}>
              {printableSame.length > 0 ? (
                <div className="btn-group">
                  <button
                    className="button small secondary"
                    type="button"
                    onClick={selectAllSame}
                    disabled={allSameSelected}
                  >
                    不要分をすべて選択
                  </button>
                  <button
                    className="button small secondary"
                    type="button"
                    onClick={clearSame}
                    disabled={selectedSameCount === 0}
                  >
                    不要分の選択を解除
                  </button>
                </div>
              ) : null}
              <div className="table-wrap sticky-head">
                <table className="table">
                  <thead>
                    <tr>
                      <th className="col-nowrap">刷る</th>
                      <th className="col-nowrap">部屋</th>
                      <th className="col-nowrap">氏名</th>
                      <th className="col-nowrap">最後に刷った日時</th>
                      <th>札の内容（主食 ／ 副食 ／ 汁物）</th>
                    </tr>
                  </thead>
                  <tbody>
                    {same.map((item) => {
                      const blocked = Boolean(item.issue);
                      return (
                        <tr key={item.id} className={blocked ? "row-danger" : undefined}>
                          <td className="col-nowrap">
                            <input
                              type="checkbox"
                              name="id"
                              value={item.id}
                              checked={!blocked && selectedIds.has(item.id)}
                              disabled={blocked}
                              onChange={() => toggleOne(item.id)}
                              aria-label={`${item.name} さんの札を、もう一度刷る`}
                            />
                          </td>
                          <td className="col-nowrap">{item.room ?? "—"}</td>
                          <td className="col-nowrap">{item.name}</td>
                          <td className="col-nowrap">{item.lastPrintedLabel}</td>
                          <td>
                            <CardContentSwatches item={item} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        ) : null}
      </div>

      <div className="cards-side">
        {dateCard}
      {headerSlot
        ? createPortal(
            <>
              <span className="print-summary num" aria-live="polite">
                選択中 <strong>{totalSelected}</strong> 枚
                {totalSelected > 0 ? `（A4 ${estimatedSheets} 枚）` : ""}
              </span>
              <button className="button small" type="button" onClick={() => setSettingsOpen(true)}>
                印刷の設定
              </button>
            </>,
            headerSlot,
          )
        : null}

      {/* 印刷の設定（モーダル）。閉じていても、フォームの一部として送られるよう、DOM には残して隠す */}
      <div
        className="modal-backdrop"
        hidden={!settingsOpen}
        onClick={(e) => {
          if (e.target === e.currentTarget) setSettingsOpen(false);
        }}
      >
        <div className="modal-card stack" role="dialog" aria-modal="true" aria-labelledby="print-settings-title">
          <h2 id="print-settings-title" style={{ margin: 0 }}>印刷の設定</h2>

          <div
            style={{
              padding: "0.85rem 1rem",
              borderRadius: "8px",
              background: "var(--surface-subtle, var(--bg))",
              border: "1px solid var(--border)",
            }}
          >
            <div className="kpi-label">選択中の食札</div>
            <div className="kpi-value" style={{ marginTop: "0.15rem" }}>
              {totalSelected} <span style={{ fontSize: "0.95rem", fontWeight: 600 }}>枚</span>
            </div>
            <div className="kpi-sub" style={{ marginTop: "0.2rem" }}>
              {totalSelected > 0
                ? `A4 用紙 ${estimatedSheets} 枚（1 枚あたり ${cardsPerSheet} 札）`
                : "印刷する札を 1 枚以上選んでください"}
            </div>
            {selectedSameCount > 0 ? (
              <div className="kpi-sub" style={{ marginTop: "0.2rem" }}>
                内訳：要刷り直し {selectedNeedsCount} 枚 ／ 不要分 {selectedSameCount} 枚
              </div>
            ) : null}
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="layout">札の分け方</label>
            <select
              id="layout"
              name="layout"
              value={layout}
              onChange={(e) => setLayout(e.target.value as CardLayout)}
            >
              {Object.entries(LAYOUT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="template">札の大きさ・用紙の割り付け</label>
            <select
              id="template"
              name="template"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
            >
              {TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="stack">
            <button className="button" type="submit" disabled={totalSelected === 0} style={{ width: "100%" }}>
              選んだ札の印刷画面へ（{totalSelected} 枚）
            </button>
            {totalSelected > 0 ? (
              <button
                className="button small secondary"
                type="button"
                onClick={clearAll}
                style={{ width: "100%" }}
              >
                選択をすべてクリア
              </button>
            ) : null}
          </div>

          <button className="button secondary" type="button" onClick={() => setSettingsOpen(false)} style={{ width: "100%" }}>
            閉じる
          </button>
        </div>
      </div>
      </div>
    </form>
  );
}
