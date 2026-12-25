import { useId } from "react";

/**
 * 見出しの右隣に置く、Tips アイコン。
 * マウスを重ねる（またはキーボードでフォーカスする）と、説明がミニモーダルで出る。
 * 表示の切り替えは、CSS だけで行う（.tip）。
 */
export function TipHint({ children }: { children: React.ReactNode }) {
  const id = useId();
  return (
    <span className="tip">
      <button type="button" className="tip-trigger" aria-label="この画面の説明" aria-describedby={id}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 18h6" />
          <path d="M10 21h4" />
          <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1.1 2h5c.1-.8.5-1.5 1.1-2A6 6 0 0 0 12 3Z" />
        </svg>
      </button>
      <span role="tooltip" id={id} className="tip-pop">
        {children}
      </span>
    </span>
  );
}

/** ページの見出し（h1）と、その右隣の Tips（その画面の説明） */
export function PageTitle({ children, tip }: { children: React.ReactNode; tip?: React.ReactNode }) {
  return (
    <div className="page-title-row">
      <h1>{children}</h1>
      {tip ? <TipHint>{tip}</TipHint> : null}
    </div>
  );
}
