// 0007 — vai trò `app_runtime` cho tài khoản kết nối của ứng dụng (DB-SEC-002, DB-SEC-008). Trước đây ứng dụng dùng
// chung tài khoản sở hữu bảng, nên truy vấn chạy ngoài `withTenant` bỏ qua RLS.
// Vai trò này chỉ có những quyền luồng đăng nhập cần. Dữ liệu theo tenant phải qua `SET LOCAL ROLE app_rw`: tư cách thành
// viên không kế thừa quyền (cần PostgreSQL 16+), nên quên `withTenant` thì bị từ chối quyền thay vì đọc nhầm dữ liệu.
// Tài khoản có mật khẩu do `src/roles.ts` tạo, vì migration không được chứa mật khẩu. Migration chỉ thêm quyền: bản đang
// chạy bằng tài khoản cũ không bị ảnh hưởng.
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  // Vai trò là của cả cụm: hai cơ sở dữ liệu migrate cùng lúc thì bên sau đụng khoá duy nhất, coi như đã có (như 0001).
  await sql`
    SET LOCAL lock_timeout = '5s';
    SET LOCAL statement_timeout = '60s';
    DO $$ BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_runtime') THEN
        CREATE ROLE app_runtime NOLOGIN;
      END IF;
    EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
    END $$;
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT FROM pg_auth_members WHERE roleid = 'app_rw'::regrole AND member = 'app_runtime'::regrole
      ) THEN
        GRANT app_rw TO app_runtime WITH INHERIT FALSE, SET TRUE;
      END IF;
    EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
    END $$;
    GRANT SELECT (id, tenant_id, email, password_hash) ON users TO app_runtime;
    GRANT SELECT, INSERT, DELETE ON sessions TO app_runtime;
    -- /readyz đọc danh sách migration đã áp.
    GRANT SELECT ON kysely_migration TO app_runtime;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Vai trò `app_runtime` là của cả cụm (cơ sở dữ liệu khác có thể dùng), nên chỉ thu hồi quyền ở đây.
  await sql`
    SET LOCAL lock_timeout = '5s';
    SET LOCAL statement_timeout = '60s';
    REVOKE ALL ON users, sessions, kysely_migration FROM app_runtime;
  `.execute(db);
}
