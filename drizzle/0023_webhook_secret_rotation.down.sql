-- Đường lùi của 0023_webhook_secret_rotation: mất secret cũ đang giữ cho cửa sổ xoay (không mất secret hiện hành).
ALTER TABLE "provider_connections" DROP COLUMN IF EXISTS "webhook_secret_prev_enc";
-- Xoá dòng sổ để migrator chạy lại 0023 khi deploy lại (created_at = `when` trong meta/_journal.json).
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1796006681602;
