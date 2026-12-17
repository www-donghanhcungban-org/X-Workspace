import { randomBytes } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDraftService } from "@/src/actions/drafts";
import { createActionService } from "@/src/actions/ledger";
import { createReplyContextBuilder } from "@/src/conversations/reply-context";
import {
  actionLedger,
  conversations,
  members,
  messages,
  providerConnections,
  socialAccounts,
  workspaces,
} from "@/src/db/schema";
import * as schema from "@/src/db/schema";
import type { SocialProvider } from "@/src/providers/types";
import { createRetentionService } from "@/src/retention/service";
import { createSecretBox } from "@/src/security/secret-box";

import { MIGRATIONS, seedTestUsers } from "../db/helpers";
import { dropTestDatabase } from "../helpers/drop-test-db";

// RM-01 AC-RM-10/11 trên Postgres thật: khoá tư vấn theo workspace phải tuần tự hoá phần nhận yêu cầu giữa các kết nối
// khác nhau (PGlite chỉ có một kết nối nên không chứng minh được điều này). Cần TEST_DATABASE_URL; ở CI job `gate` cấp
// biến này (tests/config/ci-postgres.test.ts), cục bộ không đặt thì bỏ qua.
const ADMIN_URL = process.env.TEST_DATABASE_URL;
const d = ADMIN_URL ? describe : describe.skip;
const NOW = new Date("2026-11-22T12:00:00Z");

d("requestSend trên Postgres thật", () => {
  const dbName = `sm_rm01_${randomBytes(4).toString("hex")}`;
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let actions: ReturnType<typeof createActionService>;
  let drafts: ReturnType<typeof createDraftService>;
  // Mọi kết nối thử được mã hóa với chính khóa của worker, kể cả trong ca phải chặn gửi.
  const box = createSecretBox(randomBytes(32).toString("base64"));
  let sendCalls = 0;
  let conv: string;
  let account: string;

  async function newWorkspace(maxPerHour: number) {
    await seedTestUsers(db, ["member"]);
    const [w] = await db
      .insert(workspaces)
      .values({
        name: `W-${randomBytes(3).toString("hex")}`,
        outboundEnabled: true,
        outboundMaxPerHour: maxPerHour,
      })
      .returning();
    const ws = w!.id;
    await db
      .insert(members)
      .values([{ workspaceId: ws, userId: "member", role: "member" }]);
    const [c] = await db
      .insert(providerConnections)
      .values({
        workspaceId: ws,
        provider: "fake",
        label: "c",
        credentialsEnc: box.encrypt("KEY"),
      })
      .returning();
    const [a] = await db
      .insert(socialAccounts)
      .values({
        connectionId: c!.id,
        platform: "facebook",
        externalId: `page-${ws}`,
        displayName: "Trang",
      })
      .returning();
    account = a!.id;
    const [cv] = await db
      .insert(conversations)
      .values({
        workspaceId: ws,
        socialAccountId: account,
        externalId: "conv-1",
        participantId: "psid",
        participantName: "Lan",
      })
      .returning();
    conv = cv!.id;
    await db.insert(messages).values({
      workspaceId: ws,
      conversationId: conv,
      socialAccountId: account,
      externalId: `m-${ws}`,
      direction: "incoming",
      author: "Lan",
      text: "Còn hàng không?",
      sentAt: new Date(NOW.getTime() - 3_600_000),
    });
    return { ws };
  }

  /** `revision` ngữ cảnh hiện tại của hội thoại vừa tạo (RM-05, D-142): người duyệt vừa mở trang. */
  const revisionOf = async (ws: string) =>
    (
      await createReplyContextBuilder({ db }).build({
        actorId: "member",
        workspaceId: ws,
        conversationId: conv,
      })
    ).revision;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    await admin.query(`create database ${dbName}`);
    await admin.end();
    const u = new URL(ADMIN_URL!);
    u.pathname = `/${dbName}`;
    // Pool nhiều kết nối: đây là điều kiện để hai yêu cầu thật sự chạy song song ở phía máy chủ.
    pool = new pg.Pool({ connectionString: u.toString(), max: 12 });
    db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS });
    const provider = {
      id: "fake",
      label: "Fake",
      support: { facebook: ["dm"] },
      sendMessage: async () => {
        sendCalls += 1;
        return { messageIds: ["sapi-1"] };
      },
      listConversations: async () => ({ items: [], nextCursor: null }),
      listMessages: async () => ({ items: [], nextCursor: null }),
    } as unknown as SocialProvider;
    actions = createActionService({
      db,
      box,
      resolveProvider: () => provider,
      live: () => true,
      now: () => NOW,
    });
    drafts = createDraftService({ db, now: () => NOW });
  });

  afterAll(async () => {
    await pool.end();
    await dropTestDatabase(ADMIN_URL, dbName);
  });

  it("AC-RM-11: 10 yêu cầu song song khi còn 3 suất — đúng 3 xếp hàng, 7 bị chặn rate_limited", async () => {
    const { ws } = await newWorkspace(3);
    const ids: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      ids.push(
        (
          await drafts.create({
            actorId: "member",
            workspaceId: ws,
            conversationId: conv,
            text: `Tin ${i}`,
          })
        ).id,
      );
    }
    const expectedContextRevision = await revisionOf(ws);
    const results = await Promise.all(
      ids.map((draftId, i) =>
        actions.requestSend({
          expectedContextRevision,
          actorId: "member",
          workspaceId: ws,
          draftId,
          expectedDraftVersion: 1,
          idempotencyKey: `k-${i}`,
        }),
      ),
    );
    expect(results.filter((r) => r.state === "queued")).toHaveLength(3);
    const blocked = results.filter((r) => r.state === "blocked");
    expect(blocked).toHaveLength(7);
    expect(blocked.every((r) => r.blockedReason === "rate_limited")).toBe(true);
    const rows = await db
      .select()
      .from(actionLedger)
      .where(eq(actionLedger.workspaceId, ws));
    expect(rows).toHaveLength(10);
  });

  it("AC-RM-10: cùng khoá, cùng nội dung, 8 yêu cầu song song — một dòng sổ, mọi lời gọi cùng kết quả", async () => {
    const { ws } = await newWorkspace(100);
    const draft = await drafts.create({
      actorId: "member",
      workspaceId: ws,
      conversationId: conv,
      text: "Một tin",
    });
    const expectedContextRevision = await revisionOf(ws);
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        actions.requestSend({
          expectedContextRevision,
          actorId: "member",
          workspaceId: ws,
          draftId: draft.id,
          expectedDraftVersion: 1,
          idempotencyKey: "same",
        }),
      ),
    );
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    const rows = await db
      .select()
      .from(actionLedger)
      .where(eq(actionLedger.workspaceId, ws));
    expect(rows).toHaveLength(1);
    expect(sendCalls).toBe(0); // chỉ xếp hàng, chưa dispatch
  });

  it("mốc tin đến giữ nguyên micro giây PostgreSQL, không báo nhầm tin cũ thành tin mới", async () => {
    const { ws } = await newWorkspace(100);
    await db
      .update(messages)
      .set({
        createdAt: sql`'2026-11-22 11:00:00.123456+00'::timestamptz`,
      })
      .where(eq(messages.conversationId, conv));
    const draft = await drafts.create({
      actorId: "member",
      workspaceId: ws,
      conversationId: conv,
      text: "Một tin",
    });
    const before = sendCalls;
    const action = await actions.requestSend({
      expectedContextRevision: await revisionOf(ws),
      actorId: "member",
      workspaceId: ws,
      draftId: draft.id,
      expectedDraftVersion: 1,
      idempotencyKey: "precision",
    });
    const [match] = await db
      .select({
        equal: sql<boolean>`${actionLedger.contextIncomingWatermark} = (select max(${messages.createdAt}) from ${messages} where ${messages.conversationId} = ${conv})`,
      })
      .from(actionLedger)
      .where(eq(actionLedger.id, action.id));
    expect(match?.equal).toBe(true);
    expect(await actions.dispatch({ actionId: action.id })).toEqual({
      status: "sent",
    });
    expect(sendCalls).toBe(before + 1);
  });

  it("tin từ giao dịch bắt đầu trước nhưng commit sau khi xếp hàng phải chặn gửi [F-003/AC-12]", async () => {
    const writer = await pool.connect();
    try {
      await writer.query("begin");
      await writer.query("select pg_sleep(0.02)");
      const { ws } = await newWorkspace(100);
      const order = await writer.query<{ earlier: boolean }>(
        "select transaction_timestamp() < created_at as earlier from messages where conversation_id = $1",
        [conv],
      );
      expect(order.rows[0]?.earlier).toBe(true);
      await writer.query(
        `insert into messages (workspace_id, conversation_id, social_account_id, external_id, direction, author, text, sent_at)
         values ($1, $2, $3, $4, 'incoming', 'Lan', 'Tin mới', $5)`,
        [ws, conv, account, `late-${ws}`, NOW],
      );
      const draft = await drafts.create({
        actorId: "member",
        workspaceId: ws,
        conversationId: conv,
        text: "Một tin",
      });
      const before = sendCalls;
      const action = await actions.requestSend({
        expectedContextRevision: await revisionOf(ws),
        actorId: "member",
        workspaceId: ws,
        draftId: draft.id,
        expectedDraftVersion: 1,
        idempotencyKey: "late-commit",
      });
      await writer.query("commit");
      expect(await actions.dispatch({ actionId: action.id })).toEqual({
        status: "failed",
      });
      const [stored] = await db
        .select({ errorCode: actionLedger.errorCode })
        .from(actionLedger)
        .where(eq(actionLedger.id, action.id));
      expect(stored?.errorCode).toBe("context_changed");
      expect(sendCalls).toBe(before);
    } finally {
      await writer.query("rollback");
      writer.release();
    }
  });

  it("rollback ghi tin cũng lùi phiên bản, không làm nháp đang duyệt bị cũ giả", async () => {
    const { ws } = await newWorkspace(100);
    const [before] = await db
      .select({ revision: conversations.incomingRevision })
      .from(conversations)
      .where(eq(conversations.id, conv));
    const writer = await pool.connect();
    try {
      await writer.query("begin");
      await writer.query(
        `insert into messages (workspace_id, conversation_id, social_account_id, external_id, direction, author, text, sent_at)
         values ($1, $2, $3, $4, 'incoming', 'Lan', 'Không commit', $5)`,
        [ws, conv, account, `rollback-${ws}`, NOW],
      );
    } finally {
      await writer.query("rollback");
      writer.release();
    }
    const [after] = await db
      .select({ revision: conversations.incomingRevision })
      .from(conversations)
      .where(eq(conversations.id, conv));
    expect(after?.revision).toBe(before?.revision);
  });

  it("coverage đổi ở kết nối khác sau khi xếp hàng thì không gọi nhà cung cấp [F-003/AC-13]", async () => {
    const { ws } = await newWorkspace(100);
    const draft = await drafts.create({
      actorId: "member",
      workspaceId: ws,
      conversationId: conv,
      text: "Một tin",
    });
    const action = await actions.requestSend({
      expectedContextRevision: await revisionOf(ws),
      actorId: "member",
      workspaceId: ws,
      draftId: draft.id,
      expectedDraftVersion: 1,
      idempotencyKey: "changed-coverage",
    });
    const before = sendCalls;
    const writer = await pool.connect();
    try {
      await writer.query("begin");
      await writer.query(
        "update conversations set backfill_cursor = $1 where id = $2",
        ["gap-moi", conv],
      );
      await writer.query("commit");
    } finally {
      await writer.query("rollback");
      writer.release();
    }
    expect(await actions.dispatch({ actionId: action.id })).toEqual({
      status: "failed",
    });
    const [stored] = await db
      .select({ errorCode: actionLedger.errorCode })
      .from(actionLedger)
      .where(eq(actionLedger.id, action.id));
    expect(stored?.errorCode).toBe("context_changed");
    expect(sendCalls).toBe(before);
  });

  it("đổi tài khoản nền tảng sau khi xếp hàng thì không gọi nhà cung cấp", async () => {
    const { ws } = await newWorkspace(100);
    const draft = await drafts.create({
      actorId: "member",
      workspaceId: ws,
      conversationId: conv,
      text: "Một tin",
    });
    const action = await actions.requestSend({
      expectedContextRevision: await revisionOf(ws),
      actorId: "member",
      workspaceId: ws,
      draftId: draft.id,
      expectedDraftVersion: 1,
      idempotencyKey: "changed-account",
    });
    const before = sendCalls;
    await db
      .update(socialAccounts)
      .set({ externalId: `khac-${ws}` })
      .where(eq(socialAccounts.id, account));
    expect(await actions.dispatch({ actionId: action.id })).toEqual({
      status: "failed",
    });
    const [stored] = await db
      .select({ errorCode: actionLedger.errorCode })
      .from(actionLedger)
      .where(eq(actionLedger.id, action.id));
    expect(stored?.errorCode).toBe("target_changed");
    expect(sendCalls).toBe(before);
  });

  it("phiên bản tin đến đổi đúng khi thêm, chuyển, sửa và xóa tin", async () => {
    const { ws } = await newWorkspace(100);
    const [second] = await db
      .insert(conversations)
      .values({
        workspaceId: ws,
        socialAccountId: account,
        externalId: "revision-second",
        participantId: "second",
        participantName: "Khách thứ hai",
      })
      .returning();
    const revisions = async () => {
      const rows = await db
        .select({
          id: conversations.id,
          revision: conversations.incomingRevision,
        })
        .from(conversations)
        .where(sql`${conversations.id} in (${conv}, ${second!.id})`);
      return new Map(rows.map((row) => [row.id, row.revision]));
    };
    const before = await revisions();
    const [message] = await db
      .insert(messages)
      .values({
        workspaceId: ws,
        conversationId: conv,
        socialAccountId: account,
        externalId: `revision-${ws}`,
        direction: "outgoing",
        author: "Cửa hàng",
        text: "Chào",
        sentAt: NOW,
      })
      .returning({ id: messages.id });
    expect(await revisions()).toEqual(before);
    await db
      .update(messages)
      .set({ direction: "incoming" })
      .where(eq(messages.id, message!.id));
    let current = await revisions();
    expect(current.get(conv)).toBe(before.get(conv)! + BigInt(1));
    expect(current.get(second!.id)).toBe(before.get(second!.id));
    await db
      .update(messages)
      .set({ conversationId: second!.id })
      .where(eq(messages.id, message!.id));
    const moved = await revisions();
    expect(moved.get(conv)).toBe(current.get(conv)! + BigInt(1));
    expect(moved.get(second!.id)).toBe(current.get(second!.id)! + BigInt(1));
    await db
      .update(messages)
      .set({ text: "Đã sửa" })
      .where(eq(messages.id, message!.id));
    current = await revisions();
    expect(current.get(second!.id)).toBe(moved.get(second!.id)! + BigInt(1));
    await db.delete(messages).where(eq(messages.id, message!.id));
    const deleted = await revisions();
    expect(deleted.get(second!.id)).toBe(current.get(second!.id)! + BigInt(1));
    expect(deleted.get(conv)).toBe(current.get(conv));
  });

  it("hai lô xóa tin khác nhau qua cùng hai hội thoại không khóa ngược", async () => {
    const { ws } = await newWorkspace(100);
    const [second] = await db
      .insert(conversations)
      .values({
        workspaceId: ws,
        socialAccountId: account,
        externalId: "conv-thu-hai",
        participantId: "khach-thu-hai",
        participantName: "Khách thứ hai",
      })
      .returning();
    const ids: string[] = [];
    // Thứ tự vật lý A, B, B, A khiến hai lô cũ nắm khóa theo thứ tự ngược.
    for (const [i, conversationId] of [
      conv,
      second!.id,
      second!.id,
      conv,
    ].entries()) {
      const [m] = await db
        .insert(messages)
        .values({
          workspaceId: ws,
          conversationId,
          socialAccountId: account,
          externalId: `batch-${ws}-${i}`,
          direction: "incoming",
          author: "Lan",
          text: "tin",
          sentAt: NOW,
        })
        .returning({ id: messages.id });
      ids.push(m!.id);
    }
    // Chỉ thêm độ trễ vào database tổng hợp để hai trigger thực sự chồng nhau.
    await pool.query(`create function qa_pause_revision() returns trigger language plpgsql as $$
      begin perform pg_sleep(0.1); return new; end $$`);
    await pool.query(
      "create trigger qa_pause after update on conversations for each row execute function qa_pause_revision()",
    );
    const left = await pool.connect();
    const right = await pool.connect();
    const remove = async (client: pg.PoolClient, batch: string[]) => {
      await client.query("begin");
      try {
        await client.query("set local statement_timeout = '5s'");
        await client.query("set local enable_indexscan = off");
        await client.query("set local enable_bitmapscan = off");
        await client.query("delete from messages where id = any($1::uuid[])", [
          batch,
        ]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    };
    try {
      const results = await Promise.allSettled([
        remove(left, [ids[0]!, ids[2]!]),
        remove(right, [ids[1]!, ids[3]!]),
      ]);
      expect(results.map((result) => result.status)).toEqual([
        "fulfilled",
        "fulfilled",
      ]);
    } finally {
      left.release();
      right.release();
      await pool.query("drop trigger qa_pause on conversations");
      await pool.query("drop function qa_pause_revision()");
    }
  });
  it("dọn tin hết hạn đồng thời xóa hội thoại không khóa chéo", async () => {
    await newWorkspace(100);
    await pool.query(`create function qa_pause_parent_delete() returns trigger language plpgsql as $$
      begin perform pg_sleep(2); return old; end $$`);
    await pool.query(
      `create trigger qa_pause_parent before delete on conversations for each row execute function qa_pause_parent_delete()`,
    );
    const parent = await pool.connect();
    try {
      await parent.query("set statement_timeout = '8s'");
      const pid = (
        await parent.query<{ pid: number }>("select pg_backend_pid() as pid")
      ).rows[0]!.pid;
      const removal = parent.query("delete from conversations where id = $1", [
        conv,
      ]);
      for (let i = 0; i < 100; i++) {
        const result = await pool.query(
          "select wait_event from pg_stat_activity where pid = $1",
          [pid],
        );
        if (result.rows[0]?.wait_event === "PgSleep") break;
        await new Promise((resolve) => setTimeout(resolve, 20));
        if (i === 99) throw new Error("không quan sát được lệnh xóa cha");
      }
      const purge = createRetentionService({ db }).purgeExpired({
        now: new Date(NOW.getTime() + 366 * 86_400_000),
      });
      const results = await Promise.allSettled([removal, purge]);
      expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
    } finally {
      parent.release();
      await pool.query("drop trigger qa_pause_parent on conversations");
      await pool.query("drop function qa_pause_parent_delete()");
    }
  });
});
