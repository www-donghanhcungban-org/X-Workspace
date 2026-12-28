import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";

import * as schema from "@/src/db/schema";
import { createRetentionService } from "@/src/retention/service";
import { MIGRATIONS } from "../db/helpers";
import { dropTestDatabase } from "../helpers/drop-test-db";

const adminUrl = process.env.TEST_DATABASE_URL;
const now = new Date("2026-12-28T00:00:00Z");
const old = new Date("2024-01-01T00:00:00Z");
const boundary = new Date("2025-12-28T00:00:00Z");

describe.skipIf(!adminUrl)("AUD-DATA-012", () => {
  const name = "sm_purge_" + randomBytes(6).toString("hex");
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
  it.each(["tin mới", "hộp thư", "tin đổi ngày", "giữ vô thời hạn", "gia hạn"])(
    "kiểm lại sau khi đợi khóa với %s",
    async (change) => {
      const db = drizzle(pool, { schema });
      const {
        workspaces,
        providerConnections,
        socialAccounts,
        inboxItems,
        conversations,
        messages,
      } = schema;
      await db.delete(workspaces);
      const [ws] = await db
        .insert(workspaces)
        .values({ name: "A" })
        .returning();
      const workspaceId = ws!.id;
      const [c] = await db
        .insert(providerConnections)
        .values({
          workspaceId,
          provider: "demo",
          label: "demo",
          credentialsEnc: "mock",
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
      const base = { workspaceId, socialAccountId: a!.id };
      const inbox = change !== "tin mới" && change !== "tin đổi ngày";
      if (inbox)
        await db.insert(inboxItems).values(
          ["keep", "old"].map((externalId) => ({
            ...base,
            externalId,
            kind: "dm" as const,
            author: "Lan",
            text: "x",
            receivedAt: old,
          })),
        );
      const [keep] = await db
        .insert(conversations)
        .values(
          ["keep", "old"].map((externalId) => ({
            ...base,
            externalId,
            participantId: externalId,
            participantName: "Lan",
            lastMessageAt: old,
            createdAt: old,
          })),
        )
        .returning();
      if (change === "tin đổi ngày")
        await db.insert(messages).values({
          ...base,
          conversationId: keep!.id,
          externalId: "fresh",
          direction: "incoming",
          author: "Lan",
          text: "fresh",
          sentAt: old,
        });
      const purge = () =>
        createRetentionService({ db }).purgeExpired({ now, batchSize: 2 });
      const writer = await pool.connect();
      let pending: ReturnType<typeof purge> | undefined;
      try {
        await writer.query("begin");
        const tx = drizzle(writer, { schema });
        if (change === "tin đổi ngày") {
          await tx
            .update(messages)
            .set({ sentAt: boundary })
            .where(eq(messages.externalId, "fresh"));
        } else if (change === "tin mới") {
          // Không đổi lastMessageAt: bắt buộc đọc lại bảng con sau khi khóa cha.
          await tx.insert(messages).values({
            ...base,
            conversationId: keep!.id,
            externalId: "fresh",
            direction: "incoming",
            author: "Lan",
            text: "fresh",
            sentAt: boundary,
          });
        } else if (change === "hộp thư") {
          await tx
            .update(inboxItems)
            .set({ receivedAt: boundary })
            .where(eq(inboxItems.externalId, "keep"));
        } else {
          await tx
            .update(workspaces)
            .set(
              change === "gia hạn"
                ? { inboxRetentionDays: 1500 }
                : { retainInboxForever: true },
            )
            .where(eq(workspaces.id, workspaceId));
          await writer.query("select id from inbox_items for update");
        }
        const pid = (await writer.query("select pg_backend_pid() as pid"))
          .rows[0].pid;
        pending = purge();
        await vi.waitFor(
          async () => {
            const res = await pool.query(
              "select 1 from pg_stat_activity where $1 = any(pg_blocking_pids(pid))",
              [pid],
            );
            expect(res.rowCount).toBeGreaterThan(0);
          },
          { timeout: 5000 },
        );
        await writer.query("commit");
      } finally {
        await writer.query("rollback");
        writer.release();
        await pending;
      }
      const result = await pending;
      const policy = change === "giữ vô thời hạn" || change === "gia hạn";
      expect(result).toMatchObject({
        inboxItems: change === "hộp thư" ? 1 : 0,
        conversations: policy ? 0 : inbox ? 2 : 1,
        messages: 0,
      });
      expect(
        (await db.select().from(inboxItems)).map((x) => x.externalId).sort(),
      ).toEqual(policy ? ["keep", "old"] : inbox ? ["keep"] : []);
      expect(
        (await db.select().from(messages)).map((x) => x.externalId),
      ).toEqual(inbox ? [] : ["fresh"]);
      expect(await purge()).toMatchObject({
        conversations: 0,
        inboxItems: 0,
        messages: 0,
      });
    },
  );
});
