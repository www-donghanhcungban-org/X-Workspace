// PostgreSQL nhúng cho máy dev: không cần Docker. `db.ts` chỉ nạp tệp này khi không phải production.
import "server-only";
import { mkdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { Kysely, PGliteDialect } from "kysely";
import type { Db, Row, Tables } from "./db.ts";
import { migrate } from "./migrate.ts";

export async function openEmbedded(): Promise<Db> {
  await mkdir(".data", { recursive: true });
  const pglite = await PGlite.create(".data/db");
  try {
    await migrate({
      exec: async (text) => void (await pglite.exec(text)),
      rows: async (text) => (await pglite.query<Row>(text)).rows,
    });
  } catch (error) {
    // Lần tải trang sau mở lại từ đầu; không đóng thì mỗi lần giữ thêm cả trăm MB.
    await pglite.close();
    throw error;
  }
  return new Kysely<Tables>({ dialect: new PGliteDialect({ pglite }) });
}
