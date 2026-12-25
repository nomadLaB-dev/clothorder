"use client";

export default function GlobalError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="ja">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: "1.5rem",
          fontFamily: "system-ui, -apple-system, 'Hiragino Sans', 'Yu Gothic UI', sans-serif",
          background: "#f4f6f9",
          color: "#0f172a",
        }}
      >
        <main
          role="alert"
          style={{
            maxWidth: "30rem",
            width: "100%",
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "12px",
            padding: "1.5rem",
          }}
        >
          <h1 style={{ margin: "0 0 0.75rem", fontSize: "1.25rem" }}>問題が発生しました</h1>
          <p style={{ margin: "0 0 1.25rem", color: "#475569", lineHeight: 1.6 }}>
            画面の表示中に予期しないエラーが発生しました。お手数ですが、再読み込みしてもう一度お試しください。
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              background: "#1d4ed8",
              color: "#ffffff",
              border: "none",
              borderRadius: "8px",
              padding: "0.6rem 1.1rem",
              fontSize: "0.95rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            再試行する
          </button>
        </main>
      </body>
    </html>
  );
}
