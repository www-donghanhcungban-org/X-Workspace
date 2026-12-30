import { randomBytes } from "node:crypto";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { beforeAll, afterAll, describe, expect, it } from "vitest";

import * as schema from "@/src/db/schema";
import { createEvidenceService } from "@/src/evidence/service";
import { createMemoryBlobStore } from "@/src/evidence/blob-store";
import { MIGRATIONS } from "../db/helpers";
import { dropTestDatabase } from "../helpers/drop-test-db";

const adminUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!adminUrl)("AUD-DATA-004", () => {
  const name = "sm_ingest_" + randomBytes(6).toString("hex");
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
    });
    await migrate(drizzle(pool, { schema }), { migrationsFolder: MIGRATIONS });
  });
  afterAll(async () => {
    if (pool) {
      await pool.end();
      await dropTestDatabase(adminUrl, name);
    }
  });
  it("giữ khóa workspace chống xoá trước khi ghi blob nhưng cho phép cập nhật không đổi khóa", async () => {
    const db = drizzle(pool, { schema });
    const {
      workspaces,
      providerConnections,
      socialAccounts,
      conversations,
      messages,
    } = schema;
    const [w] = await db.insert(workspaces).values({ name: "A" }).returning();
    const ws = w!.id;
    const [c] = await db
      .insert(providerConnections)
      .values({
        workspaceId: ws,
        provider: "demo",
        label: "c",
        credentialsEnc: "v1:x",
      })
      .returning();
    const [a] = await db
      .insert(socialAccounts)
      .values({
        connectionId: c!.id,
        platform: "facebook",
        externalId: "p",
        displayName: "P",
      })
      .returning();
    const acc = a!.id;
    const [cv] = await db
      .insert(conversations)
      .values({
        workspaceId: ws,
        socialAccountId: acc,
        externalId: "c1",
        participantId: "u",
        participantName: "Lan",
      })
      .returning();

    await db.insert(messages).values({
      workspaceId: ws,
      conversationId: cv!.id,
      socialAccountId: acc,
      externalId: "m1",
      direction: "incoming",
      author: "Lan",
      text: "Tin",
      sentAt: new Date(),
    });
    const store = createMemoryBlobStore();
    const put = store.put.bind(store);
    store.put = async (hash, bytes) => {
      // Giao dịch thứ hai thử khóa ngay, không phụ thuộc vào thời gian chạy của CI.
      await pool.query(
        "select id from workspaces where id = $1 for no key update nowait",
        [ws],
      );
      await expect(
        pool.query(
          "select id from workspaces where id = $1 for update nowait",
          [ws],
        ),
      ).rejects.toMatchObject({ code: "55P03" });
      await put(hash, bytes);
    };
    const service = createEvidenceService({ db, store });
    expect(await service.backfillMessages({ workspaceId: ws })).toMatchObject({
      ingested: 1,
      failed: 0,
    });
  });
});
