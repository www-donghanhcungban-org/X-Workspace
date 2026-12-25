// `pnpm migrate`: áp migration lên PostgreSQL bằng tài khoản quản trị, tách khỏi tài khoản của ứng dụng.
import pg from "pg";
import { migrate } from "../src/server/migrate.ts";

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) {
  console.error("Thiếu MIGRATION_DATABASE_URL. Bản dev không cần lệnh này: `pnpm dev` tự áp vào PostgreSQL nhúng.");
  process.exit(2);
}
const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5_000 });
await client.connect();
try {
  const applied = await migrate({
    exec: async (text) => void (await client.query(text)),
    rows: async (text) => (await client.query<Record<string, unknown>>(text)).rows,
  });
  console.log(applied.length > 0 ? `Đã áp: ${applied.join(", ")}` : "Không có migration mới");
} finally {
  await client.end();
}
