import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/src/db/schema";
import { SendRejectedError } from "@/src/providers/types";
import { MIGRATIONS, type createTestDb } from "../db/helpers";
import { dropTestDatabase } from "../helpers/drop-test-db";
import { setup } from "./helpers";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;
d("khóa gửi theo hội thoại trên PostgreSQL", () => {
  const dbName = `xw_send_${randomBytes(4).toString("hex")}`;
  let pool: pg.Pool;
  let database: Awaited<ReturnType<typeof createTestDb>>;
  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`create database ${dbName}`);
    await admin.end();
    const dbUrl = new URL(url!);
    dbUrl.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: dbUrl.toString(), max: 10 });
    const db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS });
    database = { db } as unknown as typeof database;
  });
  afterAll(async () => {
    await pool.end();
    await dropTestDatabase(url, dbName);
  });
  it("hai worker nhận hai nháp đồng thời: chỉ một lần gọi provider, việc còn lại chờ", async () => {
    const e = await setup({}, database);
    let release!: () => void;
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    e.send.mockImplementation(async () => {
      await wait;
      return { messageIds: ["one"] };
    });
    const first = await e.draft("một");
    const second = await e.draft("hai");
    const revision = await e.rev();
    const request = (draftId: string, idempotencyKey: string) =>
      e.actions.requestSend({
        actorId: "member",
        workspaceId: e.ws,
        draftId,
        idempotencyKey,
        expectedDraftVersion: 1,
        expectedContextRevision: revision,
      });
    const a = await request(first, "first");
    const b = await request(second, "second");
    const runs = [
      e.actions.dispatch({ actionId: a.id }),
      e.actions.dispatch({ actionId: b.id }),
    ];
    try {
      await vi.waitFor(() => expect(e.send).toHaveBeenCalledTimes(1));
      const result = await Promise.race(runs);
      expect(result).toEqual({ status: "deferred" });
      expect(e.send).toHaveBeenCalledTimes(1);
    } finally {
      release();
      await Promise.all(runs);
      await database.db
        .delete(schema.workspaces)
        .where(eq(schema.workspaces.id, e.ws));
    }
  });
  it("việc chờ hội thoại không chiếm hết lô và chặn workspace khác", async () => {
    const blocked = await setup({}, database);
    const other = await setup({}, database);
    const request = async (env: typeof blocked, key: string) =>
      env.actions.requestSend({
        actorId: "member",
        workspaceId: env.ws,
        draftId: await env.draft(key),
        idempotencyKey: key,
        expectedDraftVersion: 1,
        expectedContextRevision: await env.rev(),
      });
    const unknown = await request(blocked, "unknown");
    const waiting = await request(blocked, "waiting");
    await database.db
      .update(schema.actionLedger)
      .set({ state: "send_unknown", errorCode: "interrupted" })
      .where(eq(schema.actionLedger.id, unknown.id));
    await database.db
      .update(schema.actionLedger)
      .set({ createdAt: new Date("2020-01-01T00:00:00Z") })
      .where(eq(schema.actionLedger.id, waiting.id));
    const available = await request(other, "available");
    expect(await other.actions.dispatchDue({ limit: 1 })).toMatchObject({
      sent: 1,
    });
    const [state] = await database.db
      .select()
      .from(schema.actionLedger)
      .where(eq(schema.actionLedger.id, available.id));
    expect(state!.state).toBe("confirmed");
    expect(other.send).toHaveBeenCalledTimes(1);
  });

  it("từ chối muộn gỡ khóa sau xác nhận của người", async () => {
    const e = await setup({}, database);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    e.send.mockImplementationOnce(async () => {
      await gate;
      throw new SendRejectedError("http.400", "rejected");
    });
    const request = async (key: string) =>
      e.actions.requestSend({
        actorId: "member",
        workspaceId: e.ws,
        draftId: await e.draft(key),
        idempotencyKey: key,
        expectedDraftVersion: 1,
        expectedContextRevision: await e.rev(),
      });
    const first = await request("old-rejection");
    const running = e.actions.dispatch({ actionId: first.id });
    await vi.waitFor(() => expect(e.send).toHaveBeenCalledTimes(1));
    e.state.now = new Date(e.state.now.getTime() + 600_000);
    await e.actions.recoverStuck({ olderThanMs: 600_000 });
    await e.actions.resolveUnknown({
      actorId: "admin",
      workspaceId: e.ws,
      actionId: first.id,
      outcome: "sent",
    });
    try {
      await expect(request("before-rejection")).rejects.toMatchObject({
        reason: "conversation_send_pending",
      });
    } finally {
      release();
      await running;
    }
    expect((await request("after-rejection")).state).toBe("queued");
  });
});
