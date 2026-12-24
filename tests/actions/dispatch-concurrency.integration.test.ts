import { randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDraftService } from "@/src/actions/drafts";
import { createActionService } from "@/src/actions/ledger";
import { createReplyContextBuilder } from "@/src/conversations/reply-context";
import { createReplySourceService } from "@/src/conversations/reply-sources";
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
import { createMemoryBlobStore } from "@/src/evidence/blob-store";
import { createEvidenceService } from "@/src/evidence/service";
import type { SocialProvider } from "@/src/providers/types";
import { createSecretBox } from "@/src/security/secret-box";

import { MIGRATIONS, seedTestUsers } from "../db/helpers";
import { dropTestDatabase } from "../helpers/drop-test-db";

// RM-02, AC-RM-09 trên Postgres thật: nhiều worker cùng nhận một action phải chỉ có MỘT bên gọi nhà cung cấp. PGlite chỉ
// có một kết nối nên không chứng minh được điều này. Cần TEST_DATABASE_URL (CI job `gate` cấp); cục bộ không đặt thì bỏ qua.
const ADMIN_URL = process.env.TEST_DATABASE_URL;
const d = ADMIN_URL ? describe : describe.skip;
const NOW = new Date("2026-11-22T12:00:00Z");

d("dispatch song song trên Postgres thật", () => {
  const dbName = `sm_rm02_${randomBytes(4).toString("hex")}`;
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let actions: ReturnType<typeof createActionService>;
  let drafts: ReturnType<typeof createDraftService>;
  let sendCalls = 0;
  let sendDelayMs = 0;
  let ws: string;
  let conv: string;
  let account: string;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    await admin.query(`create database ${dbName}`);
    await admin.end();
    const u = new URL(ADMIN_URL!);
    u.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: u.toString(), max: 12 });
    db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS });
    await seedTestUsers(db, ["member"]);
    const box = createSecretBox(randomBytes(32).toString("base64"));

    const [w] = await db
      .insert(workspaces)
      .values({ name: "W", outboundEnabled: true, outboundMaxPerHour: 1000 })
      .returning();
    ws = w!.id;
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
        externalId: "page-1",
        displayName: "Trang",
      })
      .returning();
    const [cv] = await db
      .insert(conversations)
      .values({
        workspaceId: ws,
        socialAccountId: a!.id,
        externalId: "conv-1",
        participantId: "psid",
        participantName: "Lan",
      })
      .returning();
    conv = cv!.id;
    account = a!.id;
    await db.insert(messages).values({
      workspaceId: ws,
      conversationId: conv,
      socialAccountId: a!.id,
      externalId: "m-in",
      direction: "incoming",
      author: "Lan",
      text: "Còn hàng không?",
      sentAt: new Date(NOW.getTime() - 3_600_000),
    });

    const provider = {
      id: "fake",
      label: "Fake",
      support: { facebook: ["dm"] },
      sendMessage: async () => {
        sendCalls += 1;
        // Giữ chỗ để các worker khác chắc chắn chạy chồng lên nhau.
        if (sendDelayMs > 0)
          await new Promise((r) => setTimeout(r, sendDelayMs));
        return { messageIds: [`sapi-${sendCalls}`] };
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

  async function queue(text: string, key: string) {
    const draft = await drafts.create({
      actorId: "member",
      workspaceId: ws,
      conversationId: conv,
      text,
    });
    const { revision } = await createReplyContextBuilder({ db }).build({
      actorId: "member",
      workspaceId: ws,
      conversationId: conv,
    });
    return actions.requestSend({
      expectedContextRevision: revision,
      actorId: "member",
      workspaceId: ws,
      draftId: draft.id,
      expectedDraftVersion: 1,
      idempotencyKey: key,
    });
  }

  it("AC-RM-09: 8 worker cùng nhận một action queued — đúng một lời gọi nhà cung cấp, 7 bên còn lại skipped", async () => {
    sendCalls = 0;
    sendDelayMs = 50;
    const a = await queue("Một tin", "k-race");
    const results = await Promise.all(
      Array.from({ length: 8 }, () => actions.dispatch({ actionId: a.id })),
    );
    expect(sendCalls).toBe(1);
    expect(results.filter((r) => r.status === "sent")).toHaveLength(1);
    expect(results.filter((r) => r.status === "skipped")).toHaveLength(7);
    const [row] = await db
      .select()
      .from(actionLedger)
      .where(eq(actionLedger.id, a.id));
    expect(row).toMatchObject({ state: "confirmed", attempts: 1 });
  });

  it("AC-RM-03 (độ chính xác micro giây): tin khách đã có lúc xếp hàng KHÔNG làm nháp cũ; chỉ tin đến SAU mốc mới chặn", async () => {
    sendCalls = 0;
    sendDelayMs = 0;
    // Mốc ghi lúc xếp hàng phải bằng chính `created_at` (micro giây) của tin đã quan sát: không có tin mới → gửi được.
    const ok = await queue("Còn hàng ạ", "k-stale-ok");
    expect(await actions.dispatch({ actionId: ok.id })).toEqual({
      status: "sent",
    });
    // Có tin khách đến SAU lúc xếp hàng → không gửi.
    const stale = await queue("Dạ còn ạ", "k-stale-new");
    await db.insert(messages).values({
      workspaceId: ws,
      conversationId: conv,
      socialAccountId: account,
      externalId: `late-${randomBytes(3).toString("hex")}`,
      direction: "incoming",
      author: "Lan",
      text: "Cho mình hỏi thêm",
      sentAt: new Date(NOW.getTime() - 1_000),
    });
    expect(await actions.dispatch({ actionId: stale.id })).toEqual({
      status: "failed",
    });
    const [row] = await db
      .select()
      .from(actionLedger)
      .where(eq(actionLedger.id, stale.id));
    expect(row).toMatchObject({
      state: "failed",
      errorCode: "context_changed",
    });
    expect(sendCalls).toBe(1);
  });

  it("AC-RM-09: dispatch lại action đã confirmed (queue replay) không gửi thêm", async () => {
    sendCalls = 0;
    sendDelayMs = 0;
    const a = await queue("Hai tin", "k-replay");
    expect(await actions.dispatch({ actionId: a.id })).toEqual({
      status: "sent",
    });
    const again = await Promise.all([
      actions.dispatch({ actionId: a.id }),
      actions.dispatch({ actionId: a.id }),
    ]);
    expect(again.every((r) => r.status === "skipped")).toBe(true);
    expect(sendCalls).toBe(1);
  });

  it("RM-05: phiên bản nguồn ghi và đọc lại qua Postgres thật khớp nhau; thu hồi trước khi gửi thì chặn", async () => {
    sendCalls = 0;
    sendDelayMs = 0;
    const evidence = createEvidenceService({
      db,
      store: createMemoryBlobStore(),
    });
    const sources = createReplySourceService({ db, evidence });
    await seedTestUsers(db, ["admin"]);
    await db
      .insert(members)
      .values({ workspaceId: ws, userId: "admin", role: "admin" });
    const { itemId } = await evidence.ingestAsSystem({
      workspaceId: ws,
      source: "document",
      externalId: "Đổi trả",
      content: "Đổi trả 7 ngày",
      contentType: "text/plain",
      observedAt: NOW,
    });
    const source = {
      actorId: "admin",
      workspaceId: ws,
      target: { type: "evidence" as const, id: itemId },
    };
    // Hai lần cho phép song song vẫn chỉ một dòng.
    await Promise.all([
      sources.allow({ ...source, kind: "policy" }),
      sources.allow({ ...source, kind: "policy" }),
    ]);
    const ok = await queue("Dạ đổi trả được ạ", "k-source-ok");
    expect(await actions.dispatch({ actionId: ok.id })).toEqual({
      status: "sent",
    });
    const stale = await queue("Dạ vâng ạ", "k-source-withdrawn");
    await sources.withdraw(source);
    expect(await actions.dispatch({ actionId: stale.id })).toEqual({
      status: "failed",
    });
    const rows = await db.select().from(actionLedger);
    expect(rows.find((r) => r.id === ok.id)!.contextSources).toMatchObject([
      { id: itemId, kind: "policy" },
    ]);
    expect(rows.find((r) => r.id === stale.id)!.errorCode).toBe(
      "context_changed",
    );
    expect(sendCalls).toBe(1);
  });
});
