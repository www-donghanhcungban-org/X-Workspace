-- Đường lùi của 0025_autovacuum_tuning: về lại ngưỡng mặc định của Postgres cho 4 bảng ghi nhiều
-- (không mất dữ liệu nghiệp vụ — chỉ đổi tham số lưu trữ).
ALTER TABLE "messages" RESET (autovacuum_vacuum_scale_factor, autovacuum_vacuum_threshold);
ALTER TABLE "inbox_items" RESET (autovacuum_vacuum_scale_factor, autovacuum_vacuum_threshold);
ALTER TABLE "action_ledger" RESET (autovacuum_vacuum_scale_factor, autovacuum_vacuum_threshold);
ALTER TABLE "audit_events" RESET (autovacuum_vacuum_scale_factor, autovacuum_vacuum_threshold);
-- Xoá dòng sổ để migrator chạy lại 0025 khi deploy lại (created_at = `when` trong meta/_journal.json).
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1796008200000;
