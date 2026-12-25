import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// TODO(security): Remove 'unsafe-inline' by adopting per-request nonces in proxy.ts
// once dynamic inline styles (e.g. master color swatches and print grid dimensions) are refactored.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ...(isProd
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // PDF のフォント（src/lib/pdf/fonts）は、実行時に fs で読むので、Next の自動の追跡には載らない。
  // PDF を出すルートの関数に含める（キーは、ルートグループ (app) を含まない URL のパス）。
  outputFileTracingIncludes: {
    "/kitchen/pdf": ["./src/lib/pdf/fonts/*.ttf"],
    "/cards/print/pdf": ["./src/lib/pdf/fonts/*.ttf"],
    "/requests/cancellation-fees/pdf": ["./src/lib/pdf/fonts/*.ttf"],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
