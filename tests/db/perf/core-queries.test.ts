import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { desc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  conversations,
  messages,
  socialAccounts,
  workspaces,
} from "@/src/db/schema";

import { createTestDb } from "../helpers";

/**
 * EXPLAIN (ANALYZE, BUFFERS) các truy vấn lõi của hộp thư hợp nhất (DB-PERF-001): danh sách hội thoại
 * (threads.list, phân trang theo workspace) và tin của một hội thoại (threads.get). Seed đủ hàng để
 * planner phải chọn thật (không phải bàn vài dòng đã rẻ hơn seq scan) — quy mô tương ứng một workspace
 * hoạt động nhiều tháng, không phải trần cứng.
 */

const EXPLAIN_DIR = "docs/db/explain";
const EPOCH = "1970-01-01T00:00:00.000Z";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let workspaceId: string;
let bigConversationId: string;

async function explain(query: {
  toSQL(): { sql: string; params: unknown[] };
}): Promise<string> {
  const { sql: text, params } = query.toSQL();
  const res = await ctx.client.query<{ "QUERY PLAN": string }>(
    `EXPLAIN (ANALYZE, BUFFERS) ${text}`,
    params as never[],
  );
  return res.rows.map((r) => r["QUERY PLAN"]).join("\n");
}

// UUID và số đo đổi sau mỗi lượt. Chỉ tạo lại báo cáo khi truy vấn hoặc chỉ mục đổi:
// UPDATE_EXPLAIN=1 npx vitest run tests/db/perf
function checkReport(
  file: string,
  table: "conversations" | "messages",
  plan: string,
) {
  const path = `${EXPLAIN_DIR}/${file}.txt`;
  if (process.env.UPDATE_EXPLAIN === "1") {
    mkdirSync(EXPLAIN_DIR, { recursive: true });
    writeFileSync(path, plan);
  }
  const saved = readFileSync(path, "utf8");
  expect(saved).toContain(` on ${table} `);
  expect(saved).toContain("Buffers:");
  expect(saved).toContain("Execution Time:");
  expect(saved).not.toMatch(new RegExp(`Seq Scan on ${table}\\b`));
}

beforeAll(async () => {
  ctx = await createTestDb();

  const [ws] = await ctx.db
    .insert(workspaces)
    .values({ name: "Perf" })
    .returning({ id: workspaces.id });
  workspaceId = ws!.id;

  const connRows = await ctx.client.query<{ id: string }>(
    `insert into provider_connections (workspace_id, provider, label, credentials_enc)
     values ($1, 'demo', 'perf', 'x') returning id`,
    [workspaceId],
  );
  const [acc] = await ctx.db
    .insert(socialAccounts)
    .values({
      connectionId: connRows.rows[0]!.id,
      platform: "facebook",
      externalId: "perf-acc",
      displayName: "Perf Acc",
    })
    .returning({ id: socialAccounts.id });
  const socialAccountId = acc!.id;

  // 4000 hội thoại trong workspace đích để lộ chi phí sort nếu thiếu chỉ mục (DB-PERF-001); mốc
  // last_message_at rải đều để planner không coi cả bảng vừa đủ nhỏ để bỏ qua chỉ mục.
  await ctx.client.query(
    `insert into conversations
       (workspace_id, social_account_id, external_id, participant_id, participant_name, last_message_at)
     select $1, $2, 'conv-' || g, 'p-' || g, 'Người ' || g,
            now() - (g || ' minutes')::interval
     from generate_series(1, 4000) g`,
    [workspaceId, socialAccountId],
  );
  const bigRows = await ctx.client.query<{ id: string }>(
    `select id from conversations where workspace_id = $1 order by last_message_at desc limit 1`,
    [workspaceId],
  );
  bigConversationId = bigRows.rows[0]!.id;

  // Một hội thoại dài 500 tin để lộ chi phí thiếu chỉ mục cho threads.get().
  await ctx.client.query(
    `insert into messages
       (workspace_id, conversation_id, social_account_id, external_id, direction, author, text, sent_at)
     select $1, $2, $3, 'm-' || g, 'incoming', 'Người', 'Tin ' || g,
            now() - (g || ' minutes')::interval
     from generate_series(1, 500) g`,
    [workspaceId, bigConversationId, socialAccountId],
  );

  // Không ANALYZE thì planner còn ước lượng cũ (trước khi seed), không thấy đúng số dòng thật.
  await ctx.client.exec(
    "ANALYZE conversations; ANALYZE messages; ANALYZE social_accounts;",
  );
});

afterAll(async () => {
  await ctx.client.close();
});

describe("EXPLAIN truy vấn lõi (DB-PERF-001)", () => {
  it("threads.list(): lọc + sắp xếp theo workspace dùng Index Scan trên conversations_workspace_sort_idx", async () => {
    const lastAt = sql<Date>`coalesce(${conversations.lastMessageAt}, ${EPOCH}::timestamptz)`;
    const q = ctx.db
      .select({ id: conversations.id })
      .from(conversations)
      .innerJoin(
        socialAccounts,
        eq(conversations.socialAccountId, socialAccounts.id),
      )
      .where(eq(conversations.workspaceId, workspaceId))
      .orderBy(desc(lastAt), desc(conversations.id))
      .limit(31);
    const plan = await explain(q);
    expect(plan).toContain(" on conversations ");
    expect(plan).not.toMatch(/Seq Scan on conversations/);
    checkReport("conversations-list", "conversations", plan);
  });

  it("threads.get(): tin của một hội thoại không quét tuần tự bảng messages", async () => {
    const q = ctx.db
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.conversationId, bigConversationId))
      .orderBy(desc(messages.sentAt), desc(messages.id))
      .limit(101);
    const plan = await explain(q);
    expect(plan).toContain(" on messages ");
    expect(plan).not.toMatch(/Seq Scan on messages/);
    checkReport("messages-thread", "messages", plan);
  });
});
