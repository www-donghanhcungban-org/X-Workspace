-- Gỡ dấu đích; không xóa action hoặc nội dung nháp.
ALTER TABLE action_ledger DROP COLUMN IF EXISTS context_target_fingerprint;
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797389748422;
