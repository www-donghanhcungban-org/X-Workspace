-- Trả trigger theo từng dòng của 0034; đường lùi này khôi phục rủi ro deadlock khi nhiều lô khóa ngược.
DROP TRIGGER IF EXISTS messages_incoming_revision_insert ON messages;
DROP TRIGGER IF EXISTS messages_incoming_revision_delete ON messages;
DROP TRIGGER IF EXISTS messages_incoming_revision_update ON messages;
DROP FUNCTION IF EXISTS bump_incoming_revision_insert();
DROP FUNCTION IF EXISTS bump_incoming_revision_delete();
DROP FUNCTION IF EXISTS bump_incoming_revision_update();
DROP FUNCTION IF EXISTS bump_incoming_revision_set(uuid[]);
CREATE FUNCTION bump_incoming_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.direction = 'incoming' THEN
      UPDATE conversations SET incoming_revision = incoming_revision + 1 WHERE id = NEW.conversation_id;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.direction = 'incoming' THEN
      UPDATE conversations SET incoming_revision = incoming_revision + 1 WHERE id = OLD.conversation_id;
    END IF;
  ELSIF OLD.direction = 'incoming' OR NEW.direction = 'incoming' THEN
    PERFORM id FROM conversations WHERE id IN (OLD.conversation_id, NEW.conversation_id) ORDER BY id FOR UPDATE;
    IF OLD.direction = 'incoming' THEN
      UPDATE conversations SET incoming_revision = incoming_revision + 1 WHERE id = OLD.conversation_id;
    END IF;
    IF NEW.direction = 'incoming' AND (OLD.direction <> 'incoming' OR NEW.conversation_id <> OLD.conversation_id) THEN
      UPDATE conversations SET incoming_revision = incoming_revision + 1 WHERE id = NEW.conversation_id;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER messages_incoming_revision AFTER INSERT OR UPDATE OR DELETE ON messages
FOR EACH ROW EXECUTE FUNCTION bump_incoming_revision();
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797391457513;
