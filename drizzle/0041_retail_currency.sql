SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
SET LOCAL statement_timeout = '30s';
--> statement-breakpoint
-- F-009 nạp đồng nguyên. Hằng VND cũng áp dụng cho hàng có trước khi thêm cột.
ALTER TABLE "retail_sales_daily" ADD COLUMN IF NOT EXISTS "currency" char(3) DEFAULT 'VND' NOT NULL;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'retail_sales_daily'::regclass
      AND conname = 'retail_sales_daily_currency_check'
  ) THEN
    ALTER TABLE "retail_sales_daily" ADD CONSTRAINT "retail_sales_daily_currency_check"
      CHECK ("currency" = 'VND') NOT VALID;
  END IF;
END $$;
