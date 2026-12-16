-- Khóa các hội thoại theo thứ tự cố định cho mỗi lệnh ghi/xóa, tránh thứ tự ngược giữa hai lô tin.
DROP TRIGGER messages_incoming_revision ON messages;--> statement-breakpoint
DROP FUNCTION bump_incoming_revision();--> statement-breakpoint
CREATE FUNCTION bump_incoming_revision_set(ids uuid[]) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  -- NO KEY UPDATE tương thích với khóa KEY SHARE mà FK của tin nắm giữ.
  PERFORM id FROM conversations WHERE id = ANY(ids) ORDER BY id FOR NO KEY UPDATE;
  UPDATE conversations SET incoming_revision = incoming_revision + 1 WHERE id = ANY(ids);
END;
$$;--> statement-breakpoint
CREATE FUNCTION bump_incoming_revision_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM bump_incoming_revision_set(ARRAY(SELECT DISTINCT conversation_id FROM new_rows WHERE direction = 'incoming'));
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE FUNCTION bump_incoming_revision_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM bump_incoming_revision_set(ARRAY(SELECT DISTINCT conversation_id FROM old_rows WHERE direction = 'incoming'));
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE FUNCTION bump_incoming_revision_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM bump_incoming_revision_set(ARRAY(SELECT conversation_id FROM old_rows WHERE direction = 'incoming' UNION SELECT conversation_id FROM new_rows WHERE direction = 'incoming'));
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER messages_incoming_revision_insert AFTER INSERT ON messages REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION bump_incoming_revision_insert();--> statement-breakpoint
CREATE TRIGGER messages_incoming_revision_delete AFTER DELETE ON messages REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION bump_incoming_revision_delete();--> statement-breakpoint
CREATE TRIGGER messages_incoming_revision_update AFTER UPDATE ON messages REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION bump_incoming_revision_update();
