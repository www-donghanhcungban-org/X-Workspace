SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
SET LOCAL statement_timeout = '30s';
--> statement-breakpoint
ALTER TABLE "social_accounts" ADD COLUMN IF NOT EXISTS "conversation_cursor" text;
