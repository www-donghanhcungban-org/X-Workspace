import { randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";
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
import { createSecretBox } from "@/src/security/secret-box";

import { MIGRATIONS } from "../db/helpers";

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
  let sendCalls = 0;
  let conv: string;
  let account: string;

  async function newWorkspace(maxPerHour: number) {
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
    const box = createSecretBox(randomBytes(32).toString("base64"));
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
    return { ws, box };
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
    const box = createSecretBox(randomBytes(32).toString("base64"));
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
    const admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    await admin.query(`drop database if exists ${dbName} with (force)`);
    await admin.end();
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
});
