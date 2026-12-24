CREATE TABLE "reply_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"evidence_item_id" uuid,
	"decision_id" uuid,
	"audience" text DEFAULT 'internal' NOT NULL,
	"kind" text NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reply_sources_evidence" UNIQUE("evidence_item_id"),
	CONSTRAINT "reply_sources_decision" UNIQUE("decision_id"),
	CONSTRAINT "reply_sources_target_check" CHECK (num_nonnulls("reply_sources"."evidence_item_id", "reply_sources"."decision_id") = 1),
	CONSTRAINT "reply_sources_audience_check" CHECK ("reply_sources"."audience" in ('internal', 'customer')),
	CONSTRAINT "reply_sources_kind_check" CHECK ("reply_sources"."kind" in ('policy', 'reference'))
);
--> statement-breakpoint
ALTER TABLE "reply_sources" ADD CONSTRAINT "reply_sources_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reply_sources" ADD CONSTRAINT "reply_sources_evidence_item_id_evidence_items_id_fk" FOREIGN KEY ("evidence_item_id") REFERENCES "public"."evidence_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reply_sources" ADD CONSTRAINT "reply_sources_decision_id_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reply_sources_workspace_idx" ON "reply_sources" USING btree ("workspace_id");