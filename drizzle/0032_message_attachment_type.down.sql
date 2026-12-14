-- Lùi chỉ bỏ cột loại tệp đính kèm: tin và chữ giữ nguyên; giao diện quay về không đánh dấu tin có tệp như trước AC-RM-19.
ALTER TABLE "messages" DROP COLUMN IF EXISTS "attachment_type";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797233771833;
