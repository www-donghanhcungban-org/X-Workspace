-- Lùi chỉ bỏ dấu vân tay yêu cầu: dòng sổ và trạng thái gửi giữ nguyên; khoá lũy đẳng quay về so theo nháp như trước RM-01.
ALTER TABLE "action_ledger" DROP CONSTRAINT IF EXISTS "action_ledger_fingerprint_check";
ALTER TABLE "action_ledger" DROP COLUMN IF EXISTS "request_fingerprint";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797163567670;
