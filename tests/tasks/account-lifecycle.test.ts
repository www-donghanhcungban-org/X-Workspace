import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { ConflictError } from "@/src/auth/errors";
import { hashPassword } from "@/src/auth/password";
import {
  account,
  agentBindings,
  agentTasks,
  auditEvents,
  consents,
  members,
  session,
  user,
  workspaces,
} from "@/src/db/schema";
import { createLoginThrottle } from "@/src/auth/throttle";
import { createAccountRightsService } from "@/src/retention/account";
import type { TaskState } from "@/src/tasks/port";
import { recordGrant } from "@/src/workspaces/consent";

import { createTestDb } from "../db/helpers";

const PASSWORD = "lifecycle-password-123456";
const NOW = new Date("2026-12-06T10:00:00Z");
const ACTIVE: TaskState[] = [
  "queued",
  "submitting",
  "running",
  "waiting_approval",
  "cancel_requested",
  "admission_unknown",
  "runtime_unknown",
];
const TERMINAL: TaskState[] = ["completed", "failed", "cancelled", "blocked"];

let t: Awaited<ReturnType<typeof createTestDb>>;
let passwordHash: string;
let releaseFiles: ReturnType<typeof vi.fn<() => Promise<{ files: number }>>>;
let sweepOrphanBlobs: ReturnType<
  typeof vi.fn<() => Promise<{ blobs: number; files: number }>>
>;

const rights = () =>
  createAccountRightsService({
    db: t.db,
    evidence: { releaseFiles, sweepOrphanBlobs },
    throttle: createLoginThrottle({
      db: t.db,
      secret: "k".repeat(40),
      purpose: "delete-account",
    }),
    now: () => NOW,
  });
const remove = () =>
  rights().deleteAccount({ userId: "owner", password: PASSWORD });

async function workspace(name: string, shared = false) {
  const [w] = await t.db.insert(workspaces).values({ name }).returning();
  await t.db
    .insert(members)
    .values({ workspaceId: w!.id, userId: "owner", role: "owner" });
  if (shared)
    await t.db
      .insert(members)
      .values({ workspaceId: w!.id, userId: "other", role: "owner" });
  return w!.id;
}

async function task(workspaceId: string, state: TaskState, actorId = "owner") {
  const id = randomUUID();
  const [binding] = await t.db
    .insert(agentBindings)
    .values({
      workspaceId,
      actorId,
      connectorId: `telegram:${id}`,
      state: "active",
      senderId: actorId === "owner" ? "123" : "456",
      chatId: actorId === "owner" ? "123" : "456",
      expiresAt: NOW,
    })
    .returning();
  const attempted = state !== "queued" && state !== "blocked";
  const [row] = await t.db
    .insert(agentTasks)
    .values({
      workspaceId,
      actorId,
      bindingId: binding!.id,
      sourceMessageId: id,
      sourceUpdateId: id,
      prompt: "Công việc cần giữ dấu vết",
      promptHash: "a".repeat(64),
      runtimeScope: "dedicated-runtime-scope",
      runtimeRunId: [
        "queued",
        "submitting",
        "admission_unknown",
        "blocked",
      ].includes(state)
        ? null
        : `run_${id.replaceAll("-", "")}`,
      state,
      attempts: attempted ? 1 : 0,
      claimToken: attempted ? randomUUID() : null,
      claimedAt: attempted ? NOW : null,
      contentExpiresAt: new Date(NOW.getTime() + 30 * 86_400_000),
      finishedAt: TERMINAL.includes(state) ? NOW : null,
    })
    .returning();
  return row!;
}

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});

beforeEach(async () => {
  t = await createTestDb();
  releaseFiles = vi.fn(async () => ({ files: 0 }));
  sweepOrphanBlobs = vi.fn(async () => ({ blobs: 0, files: 0 }));
  await t.db.insert(user).values([
    { id: "owner", name: "Owner", email: "owner@example.test" },
    { id: "other", name: "Other", email: "other@example.test" },
  ]);
  await t.db.insert(account).values({
    id: "credential-owner",
    accountId: "owner",
    providerId: "credential",
    userId: "owner",
    password: passwordHash,
    updatedAt: NOW,
  });
  await t.db.insert(session).values({
    id: "session-owner",
    token: "session-token-fixture",
    userId: "owner",
    expiresAt: new Date(NOW.getTime() + 86_400_000),
    updatedAt: NOW,
  });
});

afterEach(async () => {
  await t.client.close();
});

describe("xoá tài khoản phải giữ dấu vết task chưa kết thúc", () => {
  it.each(ACTIVE)(
    "chặn trạng thái %s trước cascade, giữ tài khoản/phiên/consent/task",
    async (state) => {
      const ws = await workspace("Solo");
      const pending = await task(ws, state);
      await recordGrant(t.db, {
        workspaceId: ws,
        subjectId: "owner",
        purpose: "agent_tasks",
        now: NOW,
      });

      const error = await remove().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ConflictError);
      expect(error).toMatchObject({ reason: "agent_tasks_active" });
      expect(String(error)).not.toContain(pending.id);
      expect(
        await t.db.select().from(user).where(eq(user.id, "owner")),
      ).toHaveLength(1);
      expect(
        await t.db.select().from(account).where(eq(account.userId, "owner")),
      ).toHaveLength(1);
      expect(
        await t.db.select().from(session).where(eq(session.userId, "owner")),
      ).toHaveLength(1);
      expect(
        await t.db.select().from(workspaces).where(eq(workspaces.id, ws)),
      ).toHaveLength(1);
      expect(
        await t.db.select().from(members).where(eq(members.userId, "owner")),
      ).toHaveLength(1);
      expect(await t.db.select().from(consents)).toHaveLength(1);
      expect(
        await t.db
          .select()
          .from(agentTasks)
          .where(eq(agentTasks.id, pending.id)),
      ).toEqual([pending]);
      expect(await t.db.select().from(agentBindings)).toHaveLength(1);
      expect(await t.db.select().from(auditEvents)).toHaveLength(0);
      expect(releaseFiles).not.toHaveBeenCalled();
      expect(sweepOrphanBlobs).not.toHaveBeenCalled();
    },
  );

  it.each(TERMINAL)(
    "trạng thái terminal %s không ngăn xoá tài khoản/workspace solo",
    async (state) => {
      const ws = await workspace("Solo kết thúc");
      await task(ws, state);
      const result = await remove();
      expect(result).toMatchObject({
        workspacesDeleted: 1,
        membershipsRemoved: 0,
        sessions: 1,
      });
      expect(
        await t.db.select().from(user).where(eq(user.id, "owner")),
      ).toHaveLength(0);
      expect(
        await t.db.select().from(workspaces).where(eq(workspaces.id, ws)),
      ).toHaveLength(0);
      expect(await t.db.select().from(agentTasks)).toHaveLength(0);
      expect(await t.db.select().from(agentBindings)).toHaveLength(0);
      expect(releaseFiles).toHaveBeenCalledTimes(1);
      expect(sweepOrphanBlobs).toHaveBeenCalledTimes(1);
    },
  );

  it("task của user tại workspace chung chặn cả xoá workspace solo khác trong cùng transaction", async () => {
    const solo = await workspace("Solo cần giữ");
    const shared = await workspace("Hai owner", true);
    const pending = await task(shared, "running");
    await expect(remove()).rejects.toMatchObject({
      reason: "agent_tasks_active",
    });
    expect(await t.db.select().from(workspaces)).toHaveLength(2);
    expect(
      await t.db.select().from(members).where(eq(members.userId, "owner")),
    ).toHaveLength(2);
    expect(
      await t.db.select().from(agentTasks).where(eq(agentTasks.id, pending.id)),
    ).toEqual([pending]);
    expect(
      await t.db.select().from(workspaces).where(eq(workspaces.id, solo)),
    ).toHaveLength(1);
    expect(releaseFiles).not.toHaveBeenCalled();
  });

  it("vẫn kiểm task của user khi user đã rời workspace chứa run", async () => {
    const ws = await workspace("Workspace trước đây", true);
    const pending = await task(ws, "runtime_unknown");
    await t.db.delete(members).where(eq(members.userId, "owner"));
    await expect(remove()).rejects.toMatchObject({
      reason: "agent_tasks_active",
    });
    expect(
      await t.db.select().from(user).where(eq(user.id, "owner")),
    ).toHaveLength(1);
    expect(
      await t.db.select().from(agentTasks).where(eq(agentTasks.id, pending.id)),
    ).toEqual([pending]);
    expect(releaseFiles).not.toHaveBeenCalled();
  });

  it("workspace solo còn run của actor cũ cũng không được cascade", async () => {
    const ws = await workspace("Còn run của thành viên cũ");
    const pending = await task(ws, "admission_unknown", "other");
    await expect(remove()).rejects.toMatchObject({
      reason: "agent_tasks_active",
    });
    expect(
      await t.db.select().from(workspaces).where(eq(workspaces.id, ws)),
    ).toHaveLength(1);
    expect(
      await t.db.select().from(agentTasks).where(eq(agentTasks.id, pending.id)),
    ).toEqual([pending]);
    expect(releaseFiles).not.toHaveBeenCalled();
  });

  it("run của người khác trong workspace được giữ lại không chặn user rời workspace chung", async () => {
    const ws = await workspace("Workspace của owner còn lại", true);
    const pending = await task(ws, "running", "other");
    expect(await remove()).toMatchObject({
      workspacesDeleted: 0,
      membershipsRemoved: 1,
      sessions: 1,
    });
    expect(
      await t.db.select().from(user).where(eq(user.id, "owner")),
    ).toHaveLength(0);
    expect(
      await t.db.select().from(workspaces).where(eq(workspaces.id, ws)),
    ).toHaveLength(1);
    expect(
      await t.db.select().from(agentTasks).where(eq(agentTasks.id, pending.id)),
    ).toEqual([pending]);
  });

  it("sau khi run được đối soát thành terminal, người dùng có thể xoá lại bình thường", async () => {
    const ws = await workspace("Đợi đối soát");
    const pending = await task(ws, "runtime_unknown");
    await expect(remove()).rejects.toMatchObject({
      reason: "agent_tasks_active",
    });
    await t.db
      .update(agentTasks)
      .set({ state: "completed", finishedAt: NOW })
      .where(eq(agentTasks.id, pending.id));
    expect(await remove()).toMatchObject({ workspacesDeleted: 1, sessions: 1 });
    expect(await t.db.select().from(agentTasks)).toHaveLength(0);
  });
});

describe("rights-access: lịch sử giao việc của chính chủ hiện tại", () => {
  it("ẩn công việc của chủ khác và chỉ xuất trường an toàn", async () => {
    const ws = await workspace("Chung", true);
    const mine = await task(ws, "completed");
    const other = await task(ws, "running", "other");
    await t.db
      .update(agentTasks)
      .set({ output: "Nội dung đầu ra riêng tư" })
      .where(eq(agentTasks.id, mine.id));
    const out = await rights().exportMyData({ userId: "owner" });
    expect(out.agentTasks).toEqual([
      {
        workspaceId: ws,
        id: mine.id,
        bindingId: mine.bindingId,
        state: "completed",
        createdAt: mine.createdAt.toISOString(),
        finishedAt: NOW.toISOString(),
      },
    ]);
    expect(out.agentBindings).toEqual([
      {
        workspaceId: ws,
        id: mine.bindingId,
        state: "active",
        createdAt: expect.any(String),
        confirmedAt: null,
        revokedAt: null,
      },
    ]);
    expect(JSON.stringify(out)).not.toContain(other.id);
    expect(JSON.stringify(out)).not.toContain(other.bindingId);
  });
  it("chỉ giữ 10.000 dòng mới nhất và báo phần lịch sử bị cắt", async () => {
    const ws = await workspace("Nhiều việc");
    const last = await task(ws, "queued");
    await t.db.execute(sql`
      insert into agent_tasks (workspace_id, actor_id, binding_id, source_message_id,
        source_update_id, prompt_hash, state, created_at, content_expires_at)
      select ${ws}, 'owner', ${last.bindingId}, n::text, n::text, repeat('a',64),
        'queued', now() - interval '1 year', now()
      from generate_series(1,10000) as n
    `);
    const out = await rights().exportMyData({ userId: "owner" });
    expect(out.agentHistoryTruncated).toBe(true);
    expect(out.agentTasks).toHaveLength(10000);
    expect(out.agentTasks[0]).toMatchObject({ id: last.id, finishedAt: null });
  });

  it("không trả dữ liệu sau hạ quyền hoặc rời workspace", async () => {
    const ws = await workspace("Đã rời", true);
    await task(ws, "running");
    await t.db
      .update(members)
      .set({ role: "admin" })
      .where(eq(members.userId, "owner"));
    const after = () => rights().exportMyData({ userId: "owner" });
    expect(await after()).toMatchObject({ agentTasks: [], agentBindings: [] });
    await t.db.delete(members).where(eq(members.userId, "owner"));
    expect(await after()).toMatchObject({ agentTasks: [], agentBindings: [] });
  });
});
