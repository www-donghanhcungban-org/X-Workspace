CREATE TABLE "comment_sync_checkpoints" (
  "social_account_id" uuid PRIMARY KEY NOT NULL REFERENCES "social_accounts"("id") ON DELETE CASCADE,
  "version" integer NOT NULL DEFAULT 0,
  "state" jsonb NOT NULL
);
