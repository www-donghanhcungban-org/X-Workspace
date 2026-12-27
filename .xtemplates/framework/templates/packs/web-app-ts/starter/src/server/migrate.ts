// Chạy các tệp `migrations/*.sql` theo thứ tự tên, mỗi tệp một transaction. Tệp đã áp mà bị sửa thì dừng.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Client } from "pg";

/** Phần nhỏ nhất mà cả `pg` lẫn PGlite đều có: chạy một đoạn nhiều câu và đọc hàng. */
export interface SqlRunner {
  exec(sql: string): Promise<void>;
  rows(sql: string): Promise<Record<string, unknown>[]>;
}

/** `SqlRunner` trên một kết nối `pg`. */
export const pgRunner = (client: Client): SqlRunner => ({
  exec: async (text) => void (await client.query(text)),
  rows: async (text) => (await client.query<Record<string, unknown>>(text)).rows,
});

export const MIGRATIONS = path.join(process.cwd(), "migrations");

export async function migrate(runner: SqlRunner, folder = MIGRATIONS): Promise<string[]> {
  const files = (await readdir(folder)).filter((name) => name.endsWith(".sql")).sort();
  const misnamed = files.filter((name) => !/^\d{4}_[a-z0-9_]+\.sql$/.test(name));
  if (misnamed.length > 0) throw new Error(`tên migration phải có dạng 0003_ten_bang.sql: ${misnamed.join(", ")}`);
  // Hai bản triển khai chạy cùng lúc: bản sau chờ ở khoá này rồi thấy mọi tệp đã áp.
  await runner.exec("SELECT pg_advisory_lock(4807526976)");
  try {
    await runner.exec("CREATE TABLE IF NOT EXISTS app_migrations (name text PRIMARY KEY, digest text NOT NULL)");
    const done = new Map((await runner.rows("SELECT name, digest FROM app_migrations")).map((r) => [r.name, r.digest]));
    const applied: string[] = [];
    for (const name of files) {
      const sql = await readFile(path.join(folder, name), "utf8");
      const digest = createHash("sha256").update(sql).digest("hex");
      if (done.has(name)) {
        if (done.get(name) !== digest) throw new Error(`${name} đã áp rồi mà bị sửa; hãy viết migration mới`);
        continue;
      }
      try {
        await runner.exec(
          `BEGIN; SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '60s';\n${sql}\nINSERT INTO app_migrations VALUES ('${name}', '${digest}'); COMMIT;`,
        );
      } catch (error) {
        await runner.exec("ROLLBACK");
        throw new Error(`migration ${name} lỗi`, { cause: error });
      }
      applied.push(name);
    }
    return applied;
  } finally {
    await runner.exec("SELECT pg_advisory_unlock(4807526976)");
  }
}
