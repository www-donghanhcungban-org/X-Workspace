ALTER TABLE "provider_connections" DROP COLUMN IF EXISTS "webhook_secret_prev_expires_at";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1796219017440;
