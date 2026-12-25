// 0008 — đếm lần đăng nhập theo tài khoản, dùng chung cho mọi tiến trình (BE-AUTH-003, SEC-WEB-012). `account_ref` là
// HMAC của email chứ không phải email: email không có thật cũng được đếm, và người đọc bảng hay đọc log không dò ngược
// được từ một danh sách email. Khoá HMAC sinh ngẫu nhiên lúc migrate và nằm trong `login_ref_key`; muốn xoay khoá thì
// tài khoản migration cập nhật hàng này, bộ đếm bắt đầu lại và mã tham chiếu trong log đổi.
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    SET LOCAL lock_timeout = '5s';
    SET LOCAL statement_timeout = '60s';
    CREATE TABLE login_attempts (
      account_ref text PRIMARY KEY CHECK (account_ref ~ '^[0-9a-f]{64}$'),
      attempts integer NOT NULL CHECK (attempts >= 1),
      expires_at timestamptz NOT NULL
    );
    CREATE INDEX login_attempts_expires ON login_attempts (expires_at);
    CREATE TABLE login_ref_key (
      id boolean PRIMARY KEY DEFAULT true CHECK (id),
      key bytea NOT NULL CHECK (length(key) = 32)
    );
    INSERT INTO login_ref_key (key)
      VALUES (sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())));
    GRANT SELECT, INSERT, UPDATE, DELETE ON login_attempts TO app_runtime;
    GRANT SELECT ON login_ref_key TO app_runtime;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    SET LOCAL lock_timeout = '5s';
    SET LOCAL statement_timeout = '60s';
    DROP TABLE login_ref_key;
    DROP TABLE login_attempts;
  `.execute(db);
}
