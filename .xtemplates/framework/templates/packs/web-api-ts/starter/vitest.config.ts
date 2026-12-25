import { defineConfig } from "vitest/config";

// Mỗi file test tự tạo cơ sở dữ liệu riêng (test/helpers.ts) nên chạy song song an toàn; cần tài khoản quản trị
// Postgres thật ở MIGRATION_DATABASE_URL, chưa đặt thì DATABASE_URL. Thiếu cả hai → test đỏ, không bỏ qua (cổng rỗng là đỏ).
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
