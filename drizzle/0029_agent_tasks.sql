CREATE TABLE "agent_bindings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"connector_id" text NOT NULL,
	"state" text NOT NULL,
	"nonce_hash" text,
	"expires_at" timestamp with time zone NOT NULL,
	"sender_id" text,
	"chat_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"observed_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "agent_bindings_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "agent_bindings_nonce" UNIQUE("nonce_hash"),
	CONSTRAINT "agent_bindings_state_check" CHECK ("agent_bindings"."state" in ('pending', 'observed', 'active', 'revoked', 'expired')),
	CONSTRAINT "agent_bindings_actor_check" CHECK (length("agent_bindings"."actor_id") between 1 and 255 and length("agent_bindings"."connector_id") between 1 and 128),
	CONSTRAINT "agent_bindings_nonce_check" CHECK ("agent_bindings"."nonce_hash" is null or "agent_bindings"."nonce_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "agent_bindings_pending_check" CHECK ("agent_bindings"."state" <> 'pending' or "agent_bindings"."nonce_hash" is not null),
	CONSTRAINT "agent_bindings_principal_check" CHECK ("agent_bindings"."state" not in ('observed', 'active') or ("agent_bindings"."sender_id" is not null and "agent_bindings"."chat_id" is not null and "agent_bindings"."nonce_hash" is null))
);
--> statement-breakpoint
CREATE TABLE "agent_command_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"binding_id" uuid NOT NULL,
	"connector_id" text NOT NULL,
	"update_id" text NOT NULL,
	"message_id" text NOT NULL,
	"payload_hash" text NOT NULL,
	"decision" text NOT NULL,
	"task_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_command_receipts_update" UNIQUE("connector_id","update_id"),
	CONSTRAINT "agent_receipts_hash_check" CHECK ("agent_command_receipts"."payload_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "agent_receipts_decision_check" CHECK ("agent_command_receipts"."decision" ~ '^[a-z_]{1,32}$')
);
--> statement-breakpoint
CREATE TABLE "agent_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"binding_id" uuid NOT NULL,
	"task_id" uuid,
	"connector_id" text NOT NULL,
	"logical_key" text NOT NULL,
	"chat_id" text NOT NULL,
	"text" text NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"provider_message_id" text,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_deliveries_key" UNIQUE("connector_id","logical_key"),
	CONSTRAINT "agent_deliveries_state_check" CHECK ("agent_deliveries"."state" in ('queued', 'sending', 'sent', 'send_unknown', 'failed', 'blocked')),
	CONSTRAINT "agent_deliveries_attempts_check" CHECK ("agent_deliveries"."attempts" between 0 and 1),
	CONSTRAINT "agent_deliveries_text_check" CHECK (length(btrim("agent_deliveries"."text")) between 1 and 3500),
	CONSTRAINT "agent_deliveries_error_check" CHECK ("agent_deliveries"."error_code" is null or "agent_deliveries"."error_code" ~ '^[a-zA-Z0-9_.-]{1,64}$')
);
--> statement-breakpoint
CREATE TABLE "agent_task_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"event_key" text NOT NULL,
	"kind" text NOT NULL,
	"state" text NOT NULL,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_task_events_key" UNIQUE("task_id","event_key"),
	CONSTRAINT "agent_events_kind_check" CHECK ("agent_task_events"."kind" ~ '^[a-z_]{1,32}$'),
	CONSTRAINT "agent_events_state_check" CHECK ("agent_task_events"."state" in ('queued', 'submitting', 'running', 'waiting_approval', 'cancel_requested', 'completed', 'failed', 'cancelled', 'admission_unknown', 'runtime_unknown', 'blocked')),
	CONSTRAINT "agent_events_error_check" CHECK ("agent_task_events"."error_code" is null or "agent_task_events"."error_code" ~ '^[a-zA-Z0-9_.-]{1,64}$')
);
--> statement-breakpoint
CREATE TABLE "agent_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"binding_id" uuid NOT NULL,
	"source_message_id" text NOT NULL,
	"source_update_id" text NOT NULL,
	"prompt" text,
	"prompt_hash" text NOT NULL,
	"output" text,
	"state" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"runtime_scope" text,
	"submission_key" uuid DEFAULT gen_random_uuid() NOT NULL,
	"claim_token" uuid,
	"attempts" integer DEFAULT 0 NOT NULL,
	"runtime_run_id" text,
	"claimed_at" timestamp with time zone,
	"cancel_requested_at" timestamp with time zone,
	"stop_attempted_at" timestamp with time zone,
	"last_polled_at" timestamp with time zone,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"content_expires_at" timestamp with time zone NOT NULL,
	"purged_at" timestamp with time zone,
	CONSTRAINT "agent_tasks_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "agent_tasks_source_message" UNIQUE("binding_id","source_message_id"),
	CONSTRAINT "agent_tasks_submission_key" UNIQUE("submission_key"),
	CONSTRAINT "agent_tasks_remote_run" UNIQUE("runtime_scope","runtime_run_id"),
	CONSTRAINT "agent_tasks_state_check" CHECK ("agent_tasks"."state" in ('queued', 'submitting', 'running', 'waiting_approval', 'cancel_requested', 'completed', 'failed', 'cancelled', 'admission_unknown', 'runtime_unknown', 'blocked')),
	CONSTRAINT "agent_tasks_attempts_check" CHECK ("agent_tasks"."attempts" between 0 and 1),
	CONSTRAINT "agent_tasks_version_check" CHECK ("agent_tasks"."version" >= 1),
	CONSTRAINT "agent_tasks_prompt_check" CHECK ("agent_tasks"."prompt" is null or length(btrim("agent_tasks"."prompt")) between 1 and 8000),
	CONSTRAINT "agent_tasks_output_check" CHECK ("agent_tasks"."output" is null or length("agent_tasks"."output") <= 24000),
	CONSTRAINT "agent_tasks_hash_check" CHECK ("agent_tasks"."prompt_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "agent_tasks_error_check" CHECK ("agent_tasks"."error_code" is null or "agent_tasks"."error_code" ~ '^[a-zA-Z0-9_.-]{1,64}$'),
	CONSTRAINT "agent_tasks_claim_check" CHECK ("agent_tasks"."attempts" = 0 or ("agent_tasks"."claim_token" is not null and "agent_tasks"."claimed_at" is not null and "agent_tasks"."runtime_scope" is not null))
);
--> statement-breakpoint
ALTER TABLE "consents" DROP CONSTRAINT "consents_purpose_check";--> statement-breakpoint
ALTER TABLE "agent_bindings" ADD CONSTRAINT "agent_bindings_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_command_receipts" ADD CONSTRAINT "agent_command_receipts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_command_receipts" ADD CONSTRAINT "agent_receipts_binding_fk" FOREIGN KEY ("workspace_id","binding_id") REFERENCES "public"."agent_bindings"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_command_receipts" ADD CONSTRAINT "agent_receipts_task_fk" FOREIGN KEY ("workspace_id","task_id") REFERENCES "public"."agent_tasks"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_deliveries" ADD CONSTRAINT "agent_deliveries_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_deliveries" ADD CONSTRAINT "agent_deliveries_binding_fk" FOREIGN KEY ("workspace_id","binding_id") REFERENCES "public"."agent_bindings"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_deliveries" ADD CONSTRAINT "agent_deliveries_task_fk" FOREIGN KEY ("workspace_id","task_id") REFERENCES "public"."agent_tasks"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_task_events" ADD CONSTRAINT "agent_task_events_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_task_events" ADD CONSTRAINT "agent_events_task_fk" FOREIGN KEY ("workspace_id","task_id") REFERENCES "public"."agent_tasks"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_tasks" ADD CONSTRAINT "agent_tasks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_tasks" ADD CONSTRAINT "agent_tasks_binding_fk" FOREIGN KEY ("workspace_id","binding_id") REFERENCES "public"."agent_bindings"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_bindings_principal_active" ON "agent_bindings" USING btree ("connector_id","sender_id","chat_id") WHERE "agent_bindings"."state" in ('observed', 'active');--> statement-breakpoint
CREATE INDEX "agent_bindings_owner_idx" ON "agent_bindings" USING btree ("workspace_id","actor_id");--> statement-breakpoint
CREATE INDEX "agent_receipts_binding_idx" ON "agent_command_receipts" USING btree ("workspace_id","binding_id");--> statement-breakpoint
CREATE INDEX "agent_receipts_task_idx" ON "agent_command_receipts" USING btree ("workspace_id","task_id");--> statement-breakpoint
CREATE INDEX "agent_deliveries_binding_idx" ON "agent_deliveries" USING btree ("workspace_id","binding_id");--> statement-breakpoint
CREATE INDEX "agent_deliveries_task_idx" ON "agent_deliveries" USING btree ("workspace_id","task_id");--> statement-breakpoint
CREATE INDEX "agent_deliveries_state_idx" ON "agent_deliveries" USING btree ("state","created_at");--> statement-breakpoint
CREATE INDEX "agent_events_task_idx" ON "agent_task_events" USING btree ("workspace_id","task_id","created_at");--> statement-breakpoint
CREATE INDEX "agent_tasks_binding_idx" ON "agent_tasks" USING btree ("workspace_id","binding_id");--> statement-breakpoint
CREATE INDEX "agent_tasks_owner_idx" ON "agent_tasks" USING btree ("workspace_id","actor_id","created_at");--> statement-breakpoint
CREATE INDEX "agent_tasks_state_idx" ON "agent_tasks" USING btree ("state","updated_at");--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_purpose_check" CHECK ("consents"."purpose_id" in ('ai_cloud', 'agent_tasks'));