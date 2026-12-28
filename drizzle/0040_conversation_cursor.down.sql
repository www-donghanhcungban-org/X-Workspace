-- Lùi mã worker trước. Chỉ mất vị trí quét, hội thoại và tin đã nhập vẫn còn.
SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
SET LOCAL statement_timeout = '30s';
--> statement-breakpoint
ALTER TABLE "social_accounts" DROP COLUMN IF EXISTS "conversation_cursor";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1798471274176;
