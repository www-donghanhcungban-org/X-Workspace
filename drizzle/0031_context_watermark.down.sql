-- Lùi chỉ bỏ mốc ngữ cảnh: dòng sổ và trạng thái gửi giữ nguyên; dispatch quay về không kiểm tin đến mới như trước RM-02/AC-RM-03.
ALTER TABLE "action_ledger" DROP COLUMN IF EXISTS "context_incoming_watermark";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797228069106;
