// 0006 — một khoá cho một lần tạo, một ghi chú chỉ thuộc một khoá. Ghi chú của starter bất biến nên không sao chép nội
// dung. Khoá chính phủ `tenant_id`, UNIQUE phủ `note_id`, index riêng phủ `user_id`: xoá hàng cha không quét cả bảng
// (DB-MODEL-004). `app_rw` chỉ đọc và chèn; hàng mất khi ghi chú bị xoá.
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    SET LOCAL lock_timeout = '5s';
    SET LOCAL statement_timeout = '60s';
    CREATE TABLE note_requests (
      tenant_id uuid NOT NULL DEFAULT app.current_tenant() REFERENCES tenants (id) ON DELETE RESTRICT,
      user_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
      request_id uuid NOT NULL,
      note_id uuid NOT NULL UNIQUE REFERENCES notes (id) ON DELETE CASCADE,
      PRIMARY KEY (tenant_id, user_id, request_id)
    );
    CREATE INDEX note_requests_user_id ON note_requests (user_id);
    ALTER TABLE note_requests ENABLE ROW LEVEL SECURITY;
    ALTER TABLE note_requests FORCE ROW LEVEL SECURITY;
    CREATE POLICY note_requests_tenant ON note_requests
      USING (tenant_id = app.current_tenant())
      WITH CHECK (tenant_id = app.current_tenant());
    GRANT SELECT, INSERT ON note_requests TO app_rw;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    SET LOCAL lock_timeout = '5s';
    SET LOCAL statement_timeout = '60s';
    DROP TABLE note_requests;
  `.execute(db);
}
