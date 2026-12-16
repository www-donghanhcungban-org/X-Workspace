-- Dừng outbound trước rollback runtime: bản cũ không kiểm coverage. Giữ action và nội dung đã lưu.
ALTER TABLE action_ledger DROP COLUMN IF EXISTS context_coverage_fingerprint;
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797397224297;
