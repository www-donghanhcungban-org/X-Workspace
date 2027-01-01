# Mã tiền tệ trên doanh số bán lẻ

- [x] `T-767` Mở rộng retail_sales_daily, chặn mã ngoài VND, thử lùi và nâng lại trên dữ liệu mẫu. (nguồn: DB-MODEL-002; files: docs/RUNBOOK.md, docs/ops/AUDIT-STATUS.md, drizzle, src/db/schema.ts, tests/config/baseline-floor.test.ts, tests/retail/import-storage.test.ts, docs/specs/F-009-retail-csv-import.md, docs/autopilot/DECISIONS.md, PROGRESS.md, BLUEPRINT.md) — Gate: `npx vitest run tests/db/drizzle-snapshot.test.ts tests/db/rollback-drill.test.ts tests/db/migrations-policy.test.ts tests/retail/import-storage.test.ts tests/retail/csv-import.test.ts tests/config/baseline-floor.test.ts`

F-009 ghi qua src/retail/csv-import.ts, không nhận mã tiền tệ từ tệp. Dữ liệu cũ và lệnh INSERT cũ cùng dùng mặc định VND. Mỗi tệp tối đa 20.000 dòng, chưa có số đo quy mô thật. Thêm cột hằng, không cập nhật lại từng dòng. Lùi mã đọc schema mới trước khi chạy down. Không chạy trên dữ liệu thật.
