"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { recordCardPrintsAction, type RecordState } from "../actions";

const initial: RecordState = { error: null };

/** 「PDF を開く」と、「印刷した、と記録する」ボタン。記録は、PDF を開いて、印刷してから、自分で押す。 */
export function PrintToolbar({
  entries,
  from,
  pageCount,
  layoutLabel,
  templateLabel,
  pdfHref,
}: {
  entries: Array<{ id: string; key: string }>;
  from: string;
  pageCount: number;
  layoutLabel: string;
  templateLabel: string;
  /** 食札の PDF（/cards/print/pdf）の URL */
  pdfHref: string;
}) {
  const [state, formAction, pending] = useActionState(recordCardPrintsAction, initial);
  const [printedOnce, setPrintedOnce] = useState(false);

  return (
    <div
      className="card stack"
      style={{ position: "sticky", top: "0.75rem", zIndex: 10 }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.75rem",
          flexWrap: "wrap",
        }}
      >
        <div className="tags" style={{ alignItems: "center" }}>
          <Link className="button small secondary" href={`/cards?date=${from}`}>
            ← 一覧に戻る
          </Link>
          <span className="badge info">
            {entries.length} 枚（A4 用紙 {pageCount} 枚）
          </span>
          <span className="badge off">{layoutLabel}</span>
          <span className="badge off">{templateLabel}</span>
        </div>
        <span className="badge warn">印刷設定：A4 ／ 倍率 100%（実際のサイズ） ／ 余白なし</span>
      </div>

      {state.error ? (
        <p className="banner error" role="alert" style={{ margin: 0 }}>
          {state.error}
        </p>
      ) : null}

      <div className="two-col-grid" style={{ alignItems: "stretch" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            padding: "0.75rem 1rem",
            borderRadius: "8px",
            background: "var(--surface-subtle, var(--bg))",
            border: "1px solid var(--border)",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginBottom: "0.15rem" }}>
              <span className="badge info">Step 1</span>
              <strong>PDF を開いて、印刷する</strong>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
              PDF の印刷設定で「倍率 100%（実際のサイズ）・余白なし」を選んでください（「用紙に合わせる」だと、札の大きさが変わります）。
            </p>
          </div>
          <a
            className="button col-nowrap"
            href={pdfHref}
            target="_blank"
            rel="noopener"
            onClick={() => setPrintedOnce(true)}
          >
            PDF を開く
          </a>
        </div>

        <form
          action={formAction}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            padding: "0.75rem 1rem",
            borderRadius: "8px",
            background: "var(--surface-subtle, var(--bg))",
            border: printedOnce ? "1px solid var(--primary)" : "1px solid var(--border)",
          }}
        >
          {entries.map((e) => (
            <span key={e.id} style={{ display: "none" }}>
              <input type="hidden" name="id" value={e.id} />
              <input type="hidden" name={`key:${e.id}`} value={e.key} />
            </span>
          ))}
          <input type="hidden" name="from" value={from} />
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginBottom: "0.15rem" }}>
              <span className={printedOnce ? "badge ok" : "badge off"}>Step 2</span>
              <strong>印刷できたら記録する</strong>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
              記録すると「刷り直し不要」になります（食箋が変わるまで一覧に出ません）。
            </p>
          </div>
          <button
            className={printedOnce ? "button col-nowrap" : "button secondary col-nowrap"}
            type="submit"
            disabled={pending}
          >
            {pending ? "記録しています…" : `印刷した、と記録する（${entries.length} 枚）`}
          </button>
        </form>
      </div>
    </div>
  );
}
