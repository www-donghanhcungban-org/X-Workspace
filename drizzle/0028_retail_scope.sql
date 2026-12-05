CREATE TABLE "retail_regions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id" uuid NOT NULL CONSTRAINT "retail_regions_workspace_id_workspaces_id_fk" REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "name" text NOT NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "retail_regions_workspace_id_id" UNIQUE ("workspace_id", "id"),
  CONSTRAINT "retail_regions_workspace_code" UNIQUE ("workspace_id", "code"),
  CONSTRAINT "retail_regions_code_check" CHECK ("code" ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  CONSTRAINT "retail_regions_name_check" CHECK (length("name") BETWEEN 1 AND 120 AND "name" ~ '[^[:space:]]')
);
--> statement-breakpoint
CREATE TABLE "retail_stores" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id" uuid NOT NULL CONSTRAINT "retail_stores_workspace_id_workspaces_id_fk" REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "region_id" uuid,
  "code" text NOT NULL,
  "name" text NOT NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "retail_stores_workspace_id_id" UNIQUE ("workspace_id", "id"),
  CONSTRAINT "retail_stores_workspace_code" UNIQUE ("workspace_id", "code"),
  CONSTRAINT "retail_stores_region_fk" FOREIGN KEY ("workspace_id", "region_id") REFERENCES "retail_regions" ("workspace_id", "id") ON DELETE RESTRICT,
  CONSTRAINT "retail_stores_code_check" CHECK ("code" ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  CONSTRAINT "retail_stores_name_check" CHECK (length("name") BETWEEN 1 AND 120 AND "name" ~ '[^[:space:]]')
);
--> statement-breakpoint
CREATE TABLE "retail_channels" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id" uuid NOT NULL CONSTRAINT "retail_channels_workspace_id_workspaces_id_fk" REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "name" text NOT NULL,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "retail_channels_workspace_id_id" UNIQUE ("workspace_id", "id"),
  CONSTRAINT "retail_channels_workspace_code" UNIQUE ("workspace_id", "code"),
  CONSTRAINT "retail_channels_code_check" CHECK ("code" ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  CONSTRAINT "retail_channels_name_check" CHECK (length("name") BETWEEN 1 AND 120 AND "name" ~ '[^[:space:]]')
);
--> statement-breakpoint
CREATE TABLE "retail_store_channels" (
  "workspace_id" uuid NOT NULL,
  "store_id" uuid NOT NULL,
  "channel_id" uuid NOT NULL,
  PRIMARY KEY ("workspace_id", "store_id", "channel_id"),
  CONSTRAINT "retail_store_channels_store_fk" FOREIGN KEY ("workspace_id", "store_id") REFERENCES "retail_stores" ("workspace_id", "id") ON DELETE CASCADE,
  CONSTRAINT "retail_store_channels_channel_fk" FOREIGN KEY ("workspace_id", "channel_id") REFERENCES "retail_channels" ("workspace_id", "id") ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE "retail_store_grants" (
  "workspace_id" uuid NOT NULL,
  "user_id" text NOT NULL,
  "store_id" uuid NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("workspace_id", "user_id", "store_id"),
  CONSTRAINT "retail_store_grants_member_fk" FOREIGN KEY ("workspace_id", "user_id") REFERENCES "members" ("workspace_id", "user_id") ON DELETE CASCADE,
  CONSTRAINT "retail_store_grants_store_fk" FOREIGN KEY ("workspace_id", "store_id") REFERENCES "retail_stores" ("workspace_id", "id") ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE "retail_region_grants" (
  "workspace_id" uuid NOT NULL,
  "user_id" text NOT NULL,
  "region_id" uuid NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("workspace_id", "user_id", "region_id"),
  CONSTRAINT "retail_region_grants_member_fk" FOREIGN KEY ("workspace_id", "user_id") REFERENCES "members" ("workspace_id", "user_id") ON DELETE CASCADE,
  CONSTRAINT "retail_region_grants_region_fk" FOREIGN KEY ("workspace_id", "region_id") REFERENCES "retail_regions" ("workspace_id", "id") ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX "retail_stores_region_idx" ON "retail_stores" ("workspace_id", "region_id");
--> statement-breakpoint
CREATE INDEX "retail_store_channels_channel_idx" ON "retail_store_channels" ("workspace_id", "channel_id");
--> statement-breakpoint
CREATE INDEX "retail_store_grants_store_idx" ON "retail_store_grants" ("workspace_id", "store_id");
--> statement-breakpoint
CREATE INDEX "retail_region_grants_region_idx" ON "retail_region_grants" ("workspace_id", "region_id");
