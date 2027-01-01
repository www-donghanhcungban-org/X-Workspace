-- Lùi mã ứng dụng trước. Đơn vị luôn là VND, số tiền gốc vẫn nằm trong revenue_vnd.
BEGIN;
SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
SET LOCAL statement_timeout = '30s';
--> statement-breakpoint
ALTER TABLE "retail_sales_daily" DROP COLUMN IF EXISTS "currency";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1798803437903;
COMMIT;
