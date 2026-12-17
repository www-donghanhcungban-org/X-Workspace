import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  agentBindings,
  agentCommandReceipts,
  agentDeliveries,
  agentTaskEvents,
  agentTasks,
  consents,
  members,
  workspaces,
} from "@/src/db/schema";
import {
  createTestDb,
  MIGRATIONS,
  readDownSql,
  tableNames,
  seedTestUsers,
} from "../db/helpers";
import { JOURNAL, journalWhens, TAGS } from "../db/migration-fixtures";

let t: Awaited<ReturnType<typeof createTestDb>>;
let ws: string;
let other: string;
let binding: string;
let task: string;
const NOW = new Date("2026-12-06T08:00:00Z");
const TASK_TABLES = [
  "agent_bindings",
  "agent_tasks",
  "agent_command_receipts",
  "agent_task_events",
  "agent_deliveries",
];
const taskData = () => ({
  workspaceId: ws,
  bindingId: binding,
  actorId: "owner",
  sourceMessageId: "1",
  sourceUpdateId: "1",
  prompt: "Task",
  promptHash: "a".repeat(64),
  state: "queued" as const,
  runtimeScope: "scope",
  contentExpiresAt: NOW,
});

beforeEach(async () => {
  t = await createTestDb();
  await seedTestUsers(t.db, ["owner"]);
  const w = await t.db
    .insert(workspaces)
    .values([{ name: "A" }, { name: "B" }])
    .returning();
  ws = w[0]!.id;
  other = w[1]!.id;
  await t.db
    .insert(members)
    .values({ workspaceId: ws, userId: "owner", role: "owner" });
  const [b] = await t.db
    .insert(agentBindings)
    .values({
      workspaceId: ws,
      actorId: "owner",
      connectorId: "telegram:42",
      state: "active",
      senderId: "123",
      chatId: "123",
      expiresAt: NOW,
    })
    .returning();
  binding = b!.id;
  const [a] = await t.db.insert(agentTasks).values(taskData()).returning();
  task = a!.id;
});
afterEach(async () => {
  await t.client.close();
});

describe("storage task có ràng buộc thực trên Postgres", () => {
  it("source message, receipt và principal sống có UNIQUE [F-008/AC-07]", async () => {
    await expect(
      t.db.insert(agentTasks).values(taskData()),
    ).rejects.toMatchObject({ cause: { code: "23505" } });
    await expect(
      t.db.insert(agentBindings).values({
        workspaceId: other,
        actorId: "other",
        connectorId: "telegram:42",
        state: "active",
        senderId: "123",
        chatId: "123",
        expiresAt: NOW,
      }),
    ).rejects.toMatchObject({ cause: { code: "23505" } });
    const receipt = {
      workspaceId: ws,
      bindingId: binding,
      connectorId: "telegram:42",
      updateId: "1",
      messageId: "1",
      payloadHash: "b".repeat(64),
      decision: "task_created",
      taskId: task,
    };
    await t.db.insert(agentCommandReceipts).values(receipt);
    await expect(
      t.db.insert(agentCommandReceipts).values(receipt),
    ).rejects.toMatchObject({ cause: { code: "23505" } });
  });

  it("không gắn binding/task khác workspace qua FK composite", async () => {
    await expect(
      t.db
        .insert(agentTasks)
        .values({ ...taskData(), workspaceId: other, sourceMessageId: "2" }),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
    await expect(
      t.db.insert(agentTaskEvents).values({
        workspaceId: other,
        taskId: task,
        eventKey: "x",
        kind: "created",
        state: "queued",
      }),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
    await expect(
      t.db.insert(agentDeliveries).values({
        workspaceId: other,
        taskId: task,
        bindingId: binding,
        connectorId: "telegram:42",
        logicalKey: "x",
        chatId: "123",
        text: "Notice",
      }),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
  });

  it("CHECK chặn attempts lần hai, trạng thái/hash/prompt không hợp lệ", async () => {
    for (const patch of [
      { attempts: 2 },
      { state: "invented" as never },
      { promptHash: "bad" },
      { prompt: " " },
      { output: "x".repeat(24_001) },
    ]) {
      await expect(
        t.db.update(agentTasks).set(patch).where(eq(agentTasks.id, task)),
      ).rejects.toMatchObject({ cause: { code: "23514" } });
    }
    await expect(
      t.db
        .update(agentTasks)
        .set({ attempts: 1 })
        .where(eq(agentTasks.id, task)),
    ).rejects.toMatchObject({ cause: { code: "23514" } });
  });

  it("xóa membership hoặc thu hồi binding không xóa task/receipt", async () => {
    await t.db.delete(members).where(eq(members.workspaceId, ws));
    await t.db
      .update(agentBindings)
      .set({ state: "revoked", revokedAt: NOW })
      .where(eq(agentBindings.id, binding));
    expect(await t.db.select().from(agentTasks)).toHaveLength(1);
    expect(await t.db.select().from(agentBindings)).toHaveLength(1);
  });

  it("migration down rồi up bảo toàn consent cũ và dựng lại năm bảng [F-008/AC-16]", async () => {
    for (const purposeId of ["ai_cloud", "agent_tasks"] as const)
      await t.db.insert(consents).values({
        workspaceId: ws,
        subjectId: "owner",
        purposeId,
        policyVersion: "test",
        grantedAt: NOW,
        channel: "web",
        uiSnapshotHash: "c".repeat(64),
      });
    const index = TAGS.indexOf("0029_agent_tasks");
    expect(index).toBeGreaterThanOrEqual(0);
    expect(await journalWhens(t.client)).toEqual(
      JOURNAL.map((entry) => entry.when),
    );
    for (const tag of TAGS.slice(index).reverse())
      await t.client.exec(readDownSql(tag));
    expect(await journalWhens(t.client)).toEqual(
      JOURNAL.slice(0, index).map((entry) => entry.when),
    );
    expect(
      (await tableNames(t.client)).filter((n) => TASK_TABLES.includes(n)),
    ).toEqual([]);
    expect(
      (await t.db.select().from(consents)).map((r) => r.purposeId),
    ).toEqual(["ai_cloud"]);
    await migrate(t.db, { migrationsFolder: MIGRATIONS });
    expect(await journalWhens(t.client)).toEqual(
      JOURNAL.map((entry) => entry.when),
    );
    expect(await tableNames(t.client)).toEqual(
      expect.arrayContaining(TASK_TABLES),
    );
    expect(await t.db.select().from(workspaces)).toHaveLength(2);
  });
});
