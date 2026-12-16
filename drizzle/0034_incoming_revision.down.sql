-- Chỉ lùi bộ đếm; tin và các action vẫn được giữ. Mã cũ trở lại kiểm mốc thời gian.
DROP TRIGGER IF EXISTS messages_incoming_revision ON messages;
DROP FUNCTION IF EXISTS bump_incoming_revision();
ALTER TABLE action_ledger DROP COLUMN IF EXISTS context_incoming_revision;
ALTER TABLE conversations DROP COLUMN IF EXISTS incoming_revision;
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797387795123;
