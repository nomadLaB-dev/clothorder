"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * 画面上端に追従するヘッダー（タイトル・日付操作・食事タブ）。
 * 利用者一覧の見出し行をこのヘッダーの直下に固定できるよう、ヘッダーの高さを
 * CSS 変数 `--kitchen-head-h` として親要素に公開する（折り返しで高さが変わっても追従する）。
 */
export function KitchenStickyHead({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    const host = el?.parentElement;
    if (!el || !host) return;

    const update = () => host.style.setProperty("--kitchen-head-h", `${el.offsetHeight}px`);
    update();

    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      observer.disconnect();
      host.style.removeProperty("--kitchen-head-h");
    };
  }, []);

  return (
    <div ref={ref} className="kitchen-sticky-head">
      {children}
    </div>
  );
}
