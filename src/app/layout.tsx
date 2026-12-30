import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClothOrder | 食箋管理",
  description: "介護施設と厨房をつなぐ、食箋（食事指示）の管理システム",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      {/* ブラウザ拡張（ColorZilla など）が、body に属性を足すことがあり、開発中に hydration の警告が出るため */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
