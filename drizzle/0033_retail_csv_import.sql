CREATE TABLE "retail_import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"file_sha256" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"row_count" integer NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "retail_import_batches_workspace_id_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "retail_import_batches_file" UNIQUE("workspace_id","kind","file_sha256"),
	CONSTRAINT "retail_import_batches_kind_check" CHECK ("retail_import_batches"."kind" in ('sales', 'stock')),
	CONSTRAINT "retail_import_batches_sha_check" CHECK ("retail_import_batches"."file_sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "retail_import_batches_counts_check" CHECK ("retail_import_batches"."size_bytes" > 0 and "retail_import_batches"."row_count" > 0)
);
--> statement-breakpoint
CREATE TABLE "retail_sales_daily" (
	"workspace_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"day" date NOT NULL,
	"sku" text NOT NULL,
	"quantity" integer NOT NULL,
	"revenue_vnd" bigint NOT NULL,
	"batch_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "retail_sales_daily_pkey" PRIMARY KEY("workspace_id","store_id","day","sku"),
	CONSTRAINT "retail_sales_daily_sku_check" CHECK (length("retail_sales_daily"."sku") between 1 and 64)
);
--> statement-breakpoint
CREATE TABLE "retail_stock_daily" (
	"workspace_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"day" date NOT NULL,
	"sku" text NOT NULL,
	"on_hand" integer NOT NULL,
	"batch_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "retail_stock_daily_pkey" PRIMARY KEY("workspace_id","store_id","day","sku"),
	CONSTRAINT "retail_stock_daily_sku_check" CHECK (length("retail_stock_daily"."sku") between 1 and 64),
	CONSTRAINT "retail_stock_daily_on_hand_check" CHECK ("retail_stock_daily"."on_hand" >= 0)
);
--> statement-breakpoint
ALTER TABLE "retail_import_batches" ADD CONSTRAINT "retail_import_batches_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_sales_daily" ADD CONSTRAINT "retail_sales_daily_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_sales_daily" ADD CONSTRAINT "retail_sales_daily_store_fk" FOREIGN KEY ("workspace_id","store_id") REFERENCES "public"."retail_stores"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_sales_daily" ADD CONSTRAINT "retail_sales_daily_batch_fk" FOREIGN KEY ("workspace_id","batch_id") REFERENCES "public"."retail_import_batches"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_stock_daily" ADD CONSTRAINT "retail_stock_daily_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_stock_daily" ADD CONSTRAINT "retail_stock_daily_store_fk" FOREIGN KEY ("workspace_id","store_id") REFERENCES "public"."retail_stores"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_stock_daily" ADD CONSTRAINT "retail_stock_daily_batch_fk" FOREIGN KEY ("workspace_id","batch_id") REFERENCES "public"."retail_import_batches"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "retail_sales_daily_day_idx" ON "retail_sales_daily" USING btree ("workspace_id","day");--> statement-breakpoint
CREATE INDEX "retail_sales_daily_batch_idx" ON "retail_sales_daily" USING btree ("workspace_id","batch_id");--> statement-breakpoint
CREATE INDEX "retail_stock_daily_day_idx" ON "retail_stock_daily" USING btree ("workspace_id","day");--> statement-breakpoint
CREATE INDEX "retail_stock_daily_batch_idx" ON "retail_stock_daily" USING btree ("workspace_id","batch_id");