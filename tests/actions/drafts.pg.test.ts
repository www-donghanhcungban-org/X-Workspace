import { randomBytes, randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import * as schema from "@/src/db/schema";

import { MIGRATIONS, type createTestDb } from "../db/helpers";
import { dropTestDatabase } from "../helpers/drop-test-db";
import { setup } from "./helpers";

// Khoá dòng khi tạo nháp chỉ thấy được trên Postgres thật: PGlite có một kết nối nên không có tranh chấp.
const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("tạo nháp đồng thời trên PostgreSQL", () => {
  const dbName = `xw_drafts_${randomBytes(4).toString("hex")}`;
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

  it("mất phản hồi tạo nháp: hai lần lưu lại đồng thời không nhân đôi phiên bản", async () => {
    const e = await setup({}, database);
    const base = {
      actorId: "member",
      workspaceId: e.ws,
      conversationId: e.conv,
      creationId: randomUUID(),
    };
    const first = await e.drafts.create({ ...base, text: "A" });
    const retry = { ...base, retry: true, text: "B" };
    const results = await Promise.all([
      e.drafts.create(retry),
      e.drafts.create(retry),
    ]);
    for (const d of results)
      expect(d).toMatchObject({ id: first.id, currentVersion: 2, text: "B" });
    const rows = await e.drafts.listForConversation(base);
    expect(rows).toHaveLength(1);
    const { versions } = await e.drafts.get({ ...base, draftId: first.id });
    expect(versions.map((v) => v.text)).toEqual(["A", "B"]);
  });

  it("nhiều nháp AI cùng lúc: đúng một nháp được tạo", async () => {
    const e = await setup({}, database);
    for (let round = 0; round < 10; round++) {
      await database.db.delete(schema.drafts);
      const results = await Promise.allSettled(
        Array.from({ length: 8 }, () =>
          e.drafts.create({
            actorId: "member",
            workspaceId: e.ws,
            conversationId: e.conv,
            text: "Dạ",
            source: "ai",
            onlyIfNoneOpen: true,
          }),
        ),
      );
      const failed = results.filter((r) => r.status === "rejected");
      expect(failed).toHaveLength(7);
      for (const f of failed) expect(f.reason.reason).toBe("draft_exists");
    }
  });

  it("AI và người lưu cùng lúc: chỉ còn đúng bản của người", async () => {
    const e = await setup({}, database);
    const base = {
      actorId: "member",
      workspaceId: e.ws,
      conversationId: e.conv,
    };
    for (let round = 0; round < 40; round++) {
      await database.db.delete(schema.drafts);
      const [mine] = await Promise.all([
        e.drafts.create({ ...base, text: "Bản của người" }),
        e.drafts
          .create({ ...base, text: "AI", source: "ai", onlyIfNoneOpen: true })
          .catch(() => null),
      ]);
      const open = await database.db
        .select({ id: schema.drafts.id })
        .from(schema.drafts)
        .where(eq(schema.drafts.status, "open"));
      expect(open).toEqual([{ id: mine.id }]);
    }
  });

  it.each([
    ["workspaces", false],
    ["conversations", false],
    ["conversations", true],
  ] as const)(
    "AUD-CODE-013 xoá %s khi nhận biên nhận (đã gỡ kẹt: %s) không khoá chéo sổ và nháp",
    async (table, late) => {
      const e = await setup({}, database);
      const draftId = await e.draft();
      const action = await e.actions.requestSend({
        actorId: "member",
        workspaceId: e.ws,
        draftId,
        expectedContextRevision: await e.rev(),
        expectedDraftVersion: 1,
        idempotencyKey: randomUUID(),
      });
      const deleting = await pool.connect();
      let release!: () => void;
      const ack = new Promise<void>((resolve) => {
        release = resolve;
      });
      e.send.mockImplementationOnce(async () => {
        await ack;
        return { messageIds: ["receipt"] };
      });
      const dispatch = e.actions.dispatch({ actionId: action.id });
      try {
        await vi.waitFor(() => expect(e.send).toHaveBeenCalledTimes(1));
        if (late) {
          e.state.now = new Date(e.state.now.getTime() + 600_000);
          expect(await e.actions.recoverStuck({ olderThanMs: 600_000 })).toBe(
            1,
          );
        }
        await deleting.query("begin");
        const id = table === "workspaces" ? e.ws : e.conv;
        await deleting.query(`select 1 from ${table} where id=$1 for update`, [
          id,
        ]);
        await deleting.query("select 1 from drafts where id=$1 for update", [
          draftId,
        ]);
        release();
        await vi.waitFor(async () => {
          const { rows } = await pool.query(
            "select 1 from pg_stat_activity where datname = $1 and wait_event_type = 'Lock'",
            [dbName],
          );
          expect(rows).toHaveLength(1);
        });
        await deleting.query(`delete from ${table} where id=$1`, [id]);
        await deleting.query("commit");
        expect(await dispatch).toEqual({
          status:
            table === "workspaces" ? "skipped" : late ? "send_unknown" : "sent",
        });
        const rows = await database.db
          .select()
          .from(schema.actionLedger)
          .where(eq(schema.actionLedger.id, action.id));
        if (table === "workspaces") expect(rows).toHaveLength(0);
        else
          expect(rows).toMatchObject([
            {
              state: late ? "send_unknown" : "confirmed",
              draftId: null,
              conversationId: null,
              providerMessageIds: ["receipt"],
            },
          ]);
        expect(e.send).toHaveBeenCalledTimes(1);
      } finally {
        release();
        await deleting.query("rollback");
        deleting.release();
        await dispatch;
      }
    },
  );

  it("lệnh xoá đang giữ workspace: AI chờ ở workspace chứ chưa giữ hội thoại, nên không deadlock", async () => {
    const e = await setup({}, database);
    const deleting = await pool.connect();
    try {
      await deleting.query("begin");
      await deleting.query(
        "select 1 from workspaces where id = $1 for update",
        [e.ws],
      );
      const ai = e.drafts.create({
        actorId: "member",
        workspaceId: e.ws,
        conversationId: e.conv,
        text: "AI",
        source: "ai",
        onlyIfNoneOpen: true,
      });
      await vi.waitFor(async () => {
        const { rows } = await pool.query(
          "select 1 from pg_stat_activity where datname = $1 and wait_event_type = 'Lock'",
          [dbName],
        );
        expect(rows).toHaveLength(1);
      });
      // Bước kế của lệnh xoá: khoá hội thoại. `nowait` báo lỗi ngay nếu AI đã giữ.
      await deleting.query(
        "select 1 from conversations where id = $1 for update nowait",
        [e.conv],
      );
      await deleting.query("commit");
      expect((await ai).status).toBe("open");
    } finally {
      deleting.release();
    }
  });

  it("tin khách đến dồn dập trong lúc AI và người tạo nháp: không lệnh nào bị deadlock", async () => {
    const e = await setup({}, database);
    const base = {
      actorId: "member",
      workspaceId: e.ws,
      conversationId: e.conv,
    };
    const until = Date.now() + 4_000;
    const errors: string[] = [];
    let n = 0;
    const loop = async (work: () => Promise<unknown>) => {
      while (Date.now() < until)
        await work().catch(
          (err: { cause?: { code?: string }; reason?: string }) => {
            if (err.reason === undefined)
              errors.push(err.cause?.code ?? String(err));
          },
        );
    };
    await Promise.all([
      ...Array.from({ length: 4 }, () =>
        loop(() => e.addMessage({ externalId: `don-${n++}` })),
      ),
      ...Array.from({ length: 4 }, () =>
        loop(async () => {
          await e.drafts.create({
            ...base,
            text: "AI",
            source: "ai",
            onlyIfNoneOpen: true,
          });
          await database.db.delete(schema.drafts);
        }),
      ),
      loop(() => e.drafts.create({ ...base, text: `Người ${n++}` })),
    ]);
    expect(errors).toEqual([]);
  });

  it("AUD-CODE-068: cả sửa và bỏ đã đọc v1, sửa giữ khóa trước thì bỏ không được hủy v2", async () => {
    const e = await setup({}, database);
    const input = {
      actorId: "member",
      workspaceId: e.ws,
      draftId: await e.draft("A"),
    };
    const blocker = await pool.connect();
    const waitForLocks = (count: number) =>
      vi.waitFor(async () => {
        const { rows } = await pool.query(
          "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
        );
        expect(rows).toHaveLength(count);
      });
    try {
      await blocker.query("begin");
      await blocker.query("select 1 from drafts where id = $1 for update", [
        input.draftId,
      ]);
      const edit = e.drafts.edit({ ...input, baseVersion: 1, text: "B" });
      // Cả hai đã qua load() ở READ COMMITTED, bị chặn ở UPDATE. Cho sửa xếp hàng trước.
      await waitForLocks(1);
      const discard = e.drafts
        .discard({
          expectedConversationId: e.conv,
          ...input,
          expectedVersion: 1,
        })
        .then(
          (value) => ({ value }),
          (error: unknown) => ({ error }),
        );
      await waitForLocks(2);
      await blocker.query("commit");
      await expect(edit).resolves.toMatchObject({
        currentVersion: 2,
        text: "B",
      });
      expect(await discard).toMatchObject({
        error: { reason: "version_conflict" },
      });
      await expect(e.drafts.get(input)).resolves.toMatchObject({
        status: "open",
        currentVersion: 2,
        text: "B",
      });
      expect(e.send).not.toHaveBeenCalled();
    } finally {
      await blocker.query("rollback");
      blocker.release();
    }
  });

  it("yêu cầu gửi và sửa nháp cùng lúc: không bao giờ cả hai cùng được", async () => {
    const e = await setup({}, database);
    const base = { actorId: "member", workspaceId: e.ws };
    const rev = await e.rev();
    let sent = 0;
    let edited = 0;
    // Hai lượt đầu buộc cả hai lệnh chờ cùng một dòng, theo hai thứ tự trái nhau.
    // 60 lượt sau giữ cuộc đua tự do. Độ trễ vài ms không bảo đảm thứ tự khi CI bận.
    const waitForLocks = (n: number) =>
      vi.waitFor(async () => {
        const { rows } = await pool.query(
          "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
        );
        expect(rows).toHaveLength(n);
      });
    const race = async (i: number) => {
      const draftId = await e.draft(`bản ${i}`);
      const request = async () => {
        if (i === 1) await waitForLocks(1);
        return e.actions.requestSend({
          ...base,
          draftId,
          idempotencyKey: `dua-${i}`,
          expectedDraftVersion: 1,
          expectedContextRevision: rev,
        });
      };
      const change = async () => {
        if (i === 0) await waitForLocks(1);
        return e.drafts.edit({
          ...base,
          draftId,
          baseVersion: 1,
          text: "sửa",
        });
      };
      const run = () => Promise.allSettled([request(), change()]);
      if (i >= 2) return run();

      const lock = await pool.connect();
      let results: ReturnType<typeof run>;
      try {
        await lock.query("begin");
        await lock.query("select 1 from drafts where id = $1 for update", [
          draftId,
        ]);
        results = run();
        await waitForLocks(2);
      } finally {
        try {
          await lock.query("rollback");
        } finally {
          lock.release();
        }
      }
      return results;
    };

    for (let i = 0; i < 62; i++) {
      const [send, edit] = await race(i);
      if (i === 0) expect(send.status).toBe("fulfilled");
      if (i === 1) expect(edit.status).toBe("fulfilled");
      if (send.status === "fulfilled") {
        sent++;
        expect(edit).toMatchObject({
          status: "rejected",
          reason: { reason: "draft_send_pending" },
        });
        await e.actions.cancel({ ...base, actionId: send.value.id });
      } else {
        edited++;
        expect(edit.status).toBe("fulfilled");
        expect(send.reason).toMatchObject({
          reason: "draft_version_mismatch",
        });
      }
    }
    // Cả hai thứ tự đều phải xảy ra, nếu không test chẳng đua gì.
    expect(Math.min(sent, edited)).toBeGreaterThan(0);
  });
});
