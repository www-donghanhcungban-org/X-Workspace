// `/readyz` và hai hàm mà `pnpm dev`, `pnpm db:dev` dùng: liệt kê migration còn thiếu, tạo database.
import { randomBytes } from "node:crypto";
import { type Kysely, sql } from "kysely";
import { describe, expect, it } from "vitest";
import { createDb, type Db } from "../src/db.ts";
import { createDatabase, MIGRATIONS, migrate, pendingMigrations } from "../src/migrate.ts";
import { admin, call, dbUrl, dropDatabase, freshDatabase, serve } from "./helpers.ts";

async function ready(db: Db): Promise<[number, Record<string, unknown>]> {
  const { base, close } = await serve(db);
  try {
    const r = await call(base, "GET", "/readyz");
    return [r.status, r.json];
  } finally {
    await close();
  }
}

describe("/readyz", () => {
  it("200 khi đủ migration, 503 khi còn thiếu", async () => {
    const fresh = await freshDatabase();
    const { db, owner } = fresh;
    try {
      expect(await ready(db)).toEqual([200, { status: "ready" }]);
      await migrate(owner as unknown as Kysely<unknown>, "down");
      expect(await ready(db)).toEqual([503, { status: "not_ready", reason: "migrations" }]);
    } finally {
      await dropDatabase(fresh);
    }
  });

  it("503 khi không nối được cơ sở dữ liệu, không lộ chi tiết", async () => {
    const db = createDb("postgres://postgres:x@127.0.0.1:1/none", 1);
    try {
      expect(await ready(db)).toEqual([503, { status: "not_ready", reason: "database" }]);
    } finally {
      await db.destroy();
    }
  });
});

describe("chuẩn bị database dev", () => {
  it("tạo database còn thiếu; xem migration còn thiếu không tạo bảng nào", async () => {
    const name = `t_Dev-${randomBytes(6).toString("hex")}`;
    await createDatabase(dbUrl(name));
    const db = createDb(dbUrl(name), 1);
    try {
      expect(await pendingMigrations(db)).toEqual(Object.keys(MIGRATIONS));
      const tables = await sql<{ n: string }>`
        SELECT count(*) AS n FROM information_schema.tables WHERE table_schema = 'public'`.execute(db);
      expect(tables.rows[0]?.n).toBe("0");
    } finally {
      await db.destroy();
      await admin(`DROP DATABASE IF EXISTS "${name}"`);
    }
  });
});
