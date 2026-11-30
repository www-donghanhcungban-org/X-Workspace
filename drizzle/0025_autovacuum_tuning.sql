-- DB-PERF-008: bảng ghi nhiều vacuum thường xuyên hơn mặc định (20% bảng chết mới vacuum là quá thưa
-- với bảng hàng triệu dòng) — xem docs/ops/runbooks/db-autovacuum.md.
ALTER TABLE "messages" SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_threshold = 1000);--> statement-breakpoint
ALTER TABLE "inbox_items" SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_threshold = 1000);--> statement-breakpoint
ALTER TABLE "action_ledger" SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_threshold = 1000);--> statement-breakpoint
ALTER TABLE "audit_events" SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_threshold = 1000);
