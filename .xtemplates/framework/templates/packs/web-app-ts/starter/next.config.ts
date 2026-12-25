import type { NextConfig } from "next";

// Next chèn script nội tuyến nên `script-src` cần 'unsafe-inline' khi không dùng nonce; các hướng còn lại khoá chặt.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  output: "standalone",
  // AGENTS.md của dự án do khung quản; không để Next tự ghi vào.
  agentRules: false,
  experimental: { agentUpgrade: false },
  allowedDevOrigins: ["127.0.0.1"],
  // Huy hiệu dev che nút ở góc màn hình; lỗi vẫn hiện bằng lớp phủ.
  devIndicators: false,
  poweredByHeader: false,
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
      ],
    },
  ],
};

export default config;
