import { randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import * as schema from "@/src/db/schema";
import { createMemoryBlobStore } from "@/src/evidence/blob-store";
import { createEvidenceService } from "@/src/evidence/service";
import { rebuildSearchIndex } from "@/src/search/reindex-core";
import { MIGRATIONS } from "../db/helpers";
import { dropTestDatabase } from "../helpers/drop-test-db";

const adminUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!adminUrl)("AUD-CODE-010 trên hai kết nối PostgreSQL", () => {
  const name = "sm_reindex_" + randomBytes(6).toString("hex");
  let pool: pg.Pool;
  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    try {
      await admin.query("create database " + name);
    } finally {
      await admin.end();
    }
    pool = new pg.Pool({
      connectionString: new URL("/" + name, adminUrl).href,
      max: 2,
    });
    await migrate(drizzle(pool, { schema }), { migrationsFolder: MIGRATIONS });
  });
  afterAll(async () => {
    if (pool) {
      await pool.end();
      await dropTestDatabase(adminUrl, name);
    }
  });

  it("đợi giao dịch xoá rồi bỏ qua bằng chứng vừa biến mất", async () => {
    const db = drizzle(pool, { schema });
    const store = createMemoryBlobStore();
    const [ws] = await db
      .insert(schema.workspaces)
      .values({ name: "A" })
      .returning();
    const { itemId } = await createEvidenceService({
      db,
      store,
    }).ingestAsSystem({
      workspaceId: ws!.id,
      source: "document",
      externalId: "race",
      content: "Dữ liệu thử",
      contentType: "text/plain",
      observedAt: new Date("2026-12-29T00:00:00Z"),
    });
    const worker = await pool.connect();
    const eraser = await pool.connect();
    try {
      const {
        rows: [workerInfo],
      } = await worker.query("select pg_backend_pid() as pid");
      await eraser.query("begin");
      await eraser.query("delete from evidence_items where id = $1", [itemId]);
      const run = rebuildSearchIndex(drizzle(worker, { schema }), store);
      try {
        await vi.waitFor(
          async () => {
            const { rows } = await eraser.query(
              "select 1 where pg_backend_pid() = any(pg_blocking_pids($1))",
              [workerInfo.pid],
            );
            expect(rows).toHaveLength(1);
          },
          { timeout: 5000 },
        );
      } finally {
        await eraser.query("commit");
        expect(await run).toEqual({ indexed: 0, missingBlobs: 0 });
      }
    } finally {
      eraser.release(true);
      worker.release();
    }
    expect(await db.select().from(schema.searchDocuments)).toEqual([]);
  });
});
