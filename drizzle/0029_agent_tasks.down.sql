-- Lùi làm mất binding/task/receipt/delivery và consent agent_tasks được tạo bởi lát này.
-- Dừng admission, quiesce runtime và đối soát run chưa rõ trước khi lùi; export dữ liệu cần giữ.
DROP TABLE IF EXISTS "agent_deliveries", "agent_task_events", "agent_command_receipts", "agent_tasks", "agent_bindings";
DELETE FROM "consents" WHERE "purpose_id" = 'agent_tasks';
ALTER TABLE "consents" DROP CONSTRAINT "consents_purpose_check";
ALTER TABLE "consents" ADD CONSTRAINT "consents_purpose_check" CHECK ("purpose_id" IN ('ai_cloud'));
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1796515200001;
