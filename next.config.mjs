// .mjs (không phải .ts) để image production không cần cài TypeScript chỉ để đọc cấu hình.
/** @type {import("next").NextConfig} */
const nextConfig = {
  // Không bật cacheComponents/PPR: vỏ tĩnh không mang được nonce CSP theo request (D-006).
  experimental: {
    // Mặc định 1 MB; nhập CSV bán lẻ nhận tệp tới 5 MB (F-009) cộng phần đệm của multipart (D-140).
    serverActions: { bodySizeLimit: "6mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
