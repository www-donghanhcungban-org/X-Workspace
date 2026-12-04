CREATE TABLE "workspace_features" (
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "feature_key" text NOT NULL,
  "enabled" boolean NOT NULL DEFAULT false,
  "config" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "updated_by" text NOT NULL,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "workspace_features_pkey" PRIMARY KEY ("workspace_id", "feature_key"),
  CONSTRAINT "workspace_features_key_check" CHECK (length("feature_key") BETWEEN 1 AND 128),
  CONSTRAINT "workspace_features_config_check" CHECK (jsonb_typeof("config") = 'object'),
  CONSTRAINT "workspace_features_actor_check" CHECK (length("updated_by") BETWEEN 1 AND 255)
);
