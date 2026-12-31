import { availableParallelism, totalmem } from "node:os";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// FE-TEST-003: múi giờ cố định để test không đổi kết quả theo máy chạy (worker kế thừa môi trường này).
process.env.TZ = "UTC";

// CI dùng 8 runner độc lập. Ngoài job được cấu hình, luôn chạy toàn bộ suite.
const shardText = process.env.XT_CI_SHARD_INDEX;
const shardIndex = shardText === undefined ? undefined : Number(shardText);
if (
  shardIndex !== undefined &&
  (!Number.isInteger(shardIndex) || shardIndex < 1 || shardIndex > 8)
) {
  throw new Error("XT_CI_SHARD_INDEX phải là số từ 1 đến 8");
}
const collectShard = process.env.XT_CI_COVERAGE_SHARD === "1";
if (collectShard && shardIndex === undefined)
  throw new Error("Thiếu chỉ số shard coverage");

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: {
    ...(shardIndex === undefined ? {} : { reporters: ["default", "blob"] }),
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    setupFiles: ["tests/setup/jest-dom.ts"],
    // Máy dev dùng chung ngân sách CPU với phiên khác (xt_slots, xt.yaml §ô CPU): nâng trần
    // thời gian cho beforeEach/beforeAll dựng PGlite khi máy bận, không đổi gì về assertion/ngưỡng.
    hookTimeout: 30000,
    testTimeout: 15000,
    // Mỗi worker dựng PGlite chiếm khoảng 1 GB: giới hạn theo RAM để máy nhiều nhân, ít bộ nhớ không bị
    // kernel hết bộ nhớ (17 worker trên 15 GB đã làm WSL khởi động lại). Máy CI 4 nhân không đổi.
    maxWorkers: Math.max(
      1,
      Math.min(
        availableParallelism() - 1,
        Math.floor(totalmem() / (1.5 * 1024 ** 3)),
      ),
    ),
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // QA-COV-001: báo cáo có nhánh, lưu artifact `coverage/` ở CI.
      reporter: ["text-summary", "json-summary", "lcov"],
      reportsDirectory: "coverage",
      // Sàn M và ratchet (QA-COV-002): dưới ngưỡng thì cổng đỏ; chỉ được TĂNG (tests/config/test-strategy.test.ts
      // giữ BASELINE). Không hạ ngưỡng để làm cổng xanh.
      // Đo ngày 2026-11-23 (PGlite, không có TEST_DATABASE_URL): lines 94,0 · statements 92,1 · branches 89,3 · functions 85,8.
      thresholds: collectShard
        ? undefined
        : { lines: 90, functions: 85, branches: 85, statements: 90 },
    },
  },
});
