ALTER TABLE "action_ledger" ADD COLUMN "context_incoming_revision" bigint;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "incoming_revision" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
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
    -- Lock both conversations in a stable order before updating either one.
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
$$;--> statement-breakpoint
CREATE TRIGGER messages_incoming_revision AFTER INSERT OR UPDATE OR DELETE ON messages
FOR EACH ROW EXECUTE FUNCTION bump_incoming_revision();
