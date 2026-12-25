"use client";

import Link from "next/link";

export default function AppError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <main className="center-page">
      <section className="card stack" role="alert" aria-live="assertive" style={{ maxWidth: "30rem", width: "100%" }}>
        <h1 style={{ margin: 0 }}>画面を表示できませんでした</h1>
        <p className="muted" style={{ margin: 0 }}>
          一時的な通信エラーまたはシステム上の問題が発生しました。しばらく時間をおいてから、もう一度お試しください。
        </p>
        <div className="btn-group">
          <button className="button" type="button" onClick={() => retry()}>
            再試行する
          </button>
          <Link className="button secondary" href="/">
            ホームへ戻る
          </Link>
        </div>
      </section>
    </main>
  );
}
