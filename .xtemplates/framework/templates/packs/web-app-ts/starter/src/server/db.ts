// Kết nối và ngữ cảnh tổ chức. Dữ liệu nghiệp vụ CHỈ đi qua `withOrg`: vai trò `app_rw` chịu RLS, tổ chức đặt bằng SET LOCAL nên
// hết transaction là hết. Có DATABASE_URL thì dùng PostgreSQL; máy dev không có thì chạy PostgreSQL nhúng ở `.data/`.
import "server-only";
import { Kysely, PostgresDialect, sql, type Transaction } from "kysely";
import pg from "pg";

export type Row = Record<string, unknown>;
export type Tables = Record<string, Row>;
export type Db = Kysely<Tables>;
export type Tx = Transaction<Tables>;

/** Tài khoản của ứng dụng mà đọc thẳng được dữ liệu nghiệp vụ thì quên `withOrg` là lộ dữ liệu: không khởi động. */
export async function assertSafeAccount(db: Db): Promise<void> {
  const { rows } = await sql<{ unsafe: boolean }>`
    SELECT r.rolcreaterole OR EXISTS (
      SELECT FROM pg_roles p WHERE (p.rolsuper OR p.rolbypassrls) AND pg_has_role(r.oid, p.oid, 'MEMBER')
    ) OR EXISTS (
      SELECT FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relrowsecurity
        AND has_table_privilege(c.oid, 'SELECT')
    ) AS unsafe FROM pg_roles r WHERE r.rolname = current_user`.execute(db);
  if (rows[0]?.unsafe !== false) {
    throw new Error(
      "DATABASE_URL đang dùng tài khoản đọc được mọi tổ chức; tạo tài khoản riêng theo mục Triển khai ở .xtemplates/framework/templates/packs/web-app-ts/README.md",
    );
  }
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    if (process.env.NODE_ENV !== "production") return (await import("./dev-db.ts")).openEmbedded();
    throw new Error("Thiếu DATABASE_URL");
  }
  const pool = new pg.Pool({
    connectionString: url,
    max: 10,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
  });
  pool.on("error", (error) => console.error(JSON.stringify({ event: "db_pool_error", message: error.message })));
  const db = new Kysely<Tables>({ dialect: new PostgresDialect({ pool }) });
  try {
    await assertSafeAccount(db);
  } catch (error) {
    await db.destroy();
    throw error;
  }
  return db;
}

// Next nạp lại mô-đun khi sửa mã; giữ một kết nối cho cả tiến trình. Kết nối hỏng thì lần gọi sau thử lại.
const store = globalThis as { appDb?: Promise<Db> | undefined };

export function getDb(): Promise<Db> {
  store.appDb ??= connect().catch((error: unknown) => {
    store.appDb = undefined;
    throw error;
  });
  return store.appDb;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const isUuid = (value: string): boolean => UUID.test(value);

export async function withOrg<T>(db: Db, orgId: string, run: (tx: Tx) => Promise<T>): Promise<T> {
  if (!isUuid(orgId)) throw new Error("mã tổ chức không hợp lệ");
  return db.transaction().execute(async (tx) => {
    await sql`SET LOCAL ROLE app_rw`.execute(tx);
    await sql`SELECT set_config('app.org_id', ${orgId}, true)`.execute(tx);
    return run(tx);
  });
}
