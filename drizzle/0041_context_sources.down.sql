-- Dừng outbound trước rollback runtime: bản cũ không kiểm phiên bản nguồn. Giữ action và nội dung đã lưu.
ALTER TABLE action_ledger DROP COLUMN IF EXISTS context_sources;
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1798083911703;
