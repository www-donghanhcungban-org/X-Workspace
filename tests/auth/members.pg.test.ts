import { randomBytes } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  addMember,
  changeRole,
  removeMember,
  type Db,
} from "@/src/auth/members";
import * as schema from "@/src/db/schema";
import { account, members, user, workspaces } from "@/src/db/schema";
import { hashPassword } from "@/src/auth/password";
import { createAccountRightsService } from "@/src/retention/account";
import { createWorkspaceService } from "@/src/workspaces/service";

import { MIGRATIONS } from "../db/helpers";

// Cần Postgres thật vì PGlite chạy transaction tuần tự, không tái hiện được race. Đặt
// TEST_DATABASE_URL để chạy; không đặt thì bỏ qua cục bộ. Ở CI, job `gate` cấp service Postgres và biến này
// (tests/config/ci-postgres.test.ts giữ điều đó), nên test không bị skip ngầm.
const ADMIN_URL = process.env.TEST_DATABASE_URL;
const d = ADMIN_URL ? describe : describe.skip;

d("khoá workspace trên Postgres thật (invariant: luôn còn ≥ 1 owner)", () => {
  const dbName = `sm_members_${randomBytes(4).toString("hex")}`;
  let pool: pg.Pool;
  let db: Db;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    await admin.query(`create database ${dbName}`);
    await admin.end();
    const u = new URL(ADMIN_URL!);
    u.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: u.toString(), max: 10 });
    const real = drizzle(pool, { schema });
    await migrate(real, { migrationsFolder: MIGRATIONS });
    db = real as unknown as Db;
  });

  afterAll(async () => {
    await pool.end();
    const admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    await admin.query(`drop database if exists ${dbName} with (force)`);
    await admin.end();
  });

  async function freshWorkspace() {
    const [ws] = await db.insert(workspaces).values({ name: "W" }).returning();
    await db.insert(members).values([
      { workspaceId: ws!.id, userId: "o1", role: "owner" },
      { workspaceId: ws!.id, userId: "o2", role: "owner" },
    ]);
    return ws!.id;
  }

  const ownerCount = async (ws: string) =>
    (
      await db
        .select()
        .from(members)
        .where(and(eq(members.workspaceId, ws), eq(members.role, "owner")))
    ).length;

  it("hai owner cùng hạ nhau song song: sau 30 lượt luôn còn đúng 1 owner [F-001/AC-07]", async () => {
    for (let i = 0; i < 30; i++) {
      const ws = await freshWorkspace();
      const results = await Promise.allSettled([
        changeRole(db, {
          actorId: "o1",
          workspaceId: ws,
          targetUserId: "o2",
          newRole: "member",
        }),
        changeRole(db, {
          actorId: "o2",
          workspaceId: ws,
          targetUserId: "o1",
          newRole: "member",
        }),
      ]);
      expect(await ownerCount(ws), `lượt ${i}`).toBe(1);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    }
  });

  it("hai owner cùng tự rời song song: không bao giờ còn 0 owner [F-001/AC-07]", async () => {
    for (let i = 0; i < 30; i++) {
      const ws = await freshWorkspace();
      await Promise.allSettled([
        removeMember(db, {
          actorId: "o1",
          workspaceId: ws,
          targetUserId: "o1",
        }),
        removeMember(db, {
          actorId: "o2",
          workspaceId: ws,
          targetUserId: "o2",
        }),
      ]);
      expect(await ownerCount(ws), `lượt ${i}`).toBe(1);
    }
  });
  it("hai owner xoá tài khoản đồng thời vẫn giữ owner khi còn thành viên", async () => {
    const password = "mat-khau-du-dai-123";
    const hash = await hashPassword(password);
    for (let i = 0; i < 10; i++) {
      const ids = [`delete-a-${i}`, `delete-b-${i}`, `member-${i}`];
      await db.insert(user).values(
        ids.map((id) => ({
          id,
          name: id,
          email: `${id}@example.test`,
          emailVerified: false,
        })),
      );
      await db.insert(account).values(
        ids.slice(0, 2).map((id) => ({
          id: `account-${id}`,
          accountId: id,
          providerId: "credential",
          userId: id,
          password: hash,
          updatedAt: new Date(),
        })),
      );
      const [ws] = await db
        .insert(workspaces)
        .values({ name: "Concurrent deletion" })
        .returning();
      await db.insert(members).values(
        ids.map((id, index) => ({
          workspaceId: ws!.id,
          userId: id,
          role: index < 2 ? ("owner" as const) : ("member" as const),
        })),
      );
      const rights = createAccountRightsService({
        db,
        evidence: {
          releaseFiles: async () => ({ files: 0 }),
          sweepOrphanBlobs: async () => ({ blobs: 0, files: 0 }),
        },
      });
      const results = await Promise.allSettled(
        ids
          .slice(0, 2)
          .map((userId) => rights.deleteAccount({ userId, password })),
      );
      expect(
        results.filter((result) => result.status === "fulfilled"),
        `lượt ${i}`,
      ).toHaveLength(1);
      expect(await ownerCount(ws!.id), `lượt ${i}`).toBe(1);
    }
  });
  it("xoá tài khoản đồng thời với tạo workspace hoặc thêm thành viên không để membership mồ côi", async () => {
    const password = "mat-khau-du-dai-123";
    const hash = await hashPassword(password);
    const rights = createAccountRightsService({
      db,
      evidence: {
        releaseFiles: async () => ({ files: 0 }),
        sweepOrphanBlobs: async () => ({ blobs: 0, files: 0 }),
      },
    });
    for (let i = 0; i < 12; i++) {
      const id = `race-target-${i}`;
      const owner = `race-owner-${i}`;
      await db.insert(user).values(
        [id, owner].map((v) => ({
          id: v,
          name: v,
          email: `${v}@example.test`,
        })),
      );
      await db.insert(account).values({
        id: `cred-${id}`,
        accountId: id,
        providerId: "credential",
        userId: id,
        password: hash,
        updatedAt: new Date(),
      });
      const [ws] = await db
        .insert(workspaces)
        .values({ name: "race" })
        .returning();
      await db
        .insert(members)
        .values({ workspaceId: ws!.id, userId: owner, role: "owner" });
      const results = await Promise.allSettled([
        rights.deleteAccount({ userId: id, password }),
        createWorkspaceService({ db }).create({
          actorId: id,
          name: "race-created",
        }),
        addMember(db, {
          actorId: owner,
          workspaceId: ws!.id,
          userId: id,
          role: "member",
        }),
      ]);
      expect(results[0]?.status).toBe("fulfilled");
      const existing = await db.select().from(user).where(eq(user.id, id));
      const memberRows = await db
        .select()
        .from(members)
        .where(eq(members.userId, id));
      if (existing.length === 0) expect(memberRows).toHaveLength(0);
      const orphaned = await pool.query(
        `SELECT w.id FROM workspaces w WHERE NOT EXISTS (SELECT 1 FROM members m WHERE m.workspace_id = w.id AND m.role = 'owner')`,
      );
      expect(orphaned.rows).toHaveLength(0);
    }
  }, 60000);
  it("tạo workspace và thêm thành viên phải chờ khoá tài khoản", async () => {
    const ids = ["locked-target", "locked-owner"];
    await db
      .insert(user)
      .values(ids.map((id) => ({ id, name: id, email: `${id}@example.test` })));
    const [ws] = await db
      .insert(workspaces)
      .values({ name: "lock test" })
      .returning();
    await db
      .insert(members)
      .values({ workspaceId: ws!.id, userId: ids[1]!, role: "owner" });
    const blocker = await pool.connect();
    await blocker.query("BEGIN");
    await blocker.query('SELECT id FROM "user" WHERE id = $1 FOR UPDATE', [
      ids[0],
    ]);
    const attempts = Promise.allSettled([
      createWorkspaceService({ db }).create({
        actorId: ids[0]!,
        name: "locked",
      }),
      addMember(db, {
        actorId: ids[1]!,
        workspaceId: ws!.id,
        userId: ids[0]!,
        role: "member",
      }),
    ]);
    let waiting = 0;
    try {
      for (let i = 0; i < 100 && waiting < 2; i++) {
        const result = await pool.query(
          `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%from "user"%' AND query ILIKE '%for update%'`,
        );
        waiting = result.rows[0].n;
        if (waiting < 2)
          await new Promise((resolve) => setTimeout(resolve, 50));
      }
    } finally {
      await blocker.query("ROLLBACK");
      blocker.release();
    }
    const results = await attempts;
    expect(waiting).toBe(2);
    expect(results.every((result) => result.status === "fulfilled")).toBe(true);
  }, 20000);
  it("xoá giữ khóa tài khoản trước khi chờ workspace, ngăn tạo membership mới", async () => {
    const id = "delete-locked-user";
    const owner = "delete-lock-owner";
    const password = "mat-khau-du-dai-123";
    await db.insert(user).values(
      [id, owner].map((v) => ({
        id: v,
        name: v,
        email: `${v}@example.test`,
      })),
    );
    await db.insert(account).values({
      id: `cred-${id}`,
      accountId: id,
      providerId: "credential",
      userId: id,
      password: await hashPassword(password),
      updatedAt: new Date(),
    });
    const [owned] = await db
      .insert(workspaces)
      .values({ name: "owned" })
      .returning();
    const [other] = await db
      .insert(workspaces)
      .values({ name: "other" })
      .returning();
    await db.insert(members).values([
      { workspaceId: owned!.id, userId: id, role: "owner" },
      { workspaceId: other!.id, userId: owner, role: "owner" },
    ]);
    const rights = createAccountRightsService({
      db,
      evidence: {
        releaseFiles: async () => ({ files: 0 }),
        sweepOrphanBlobs: async () => ({ blobs: 0, files: 0 }),
      },
    });
    const blocker = await pool.connect();
    await blocker.query("BEGIN");
    await blocker.query(
      "SELECT id FROM workspaces WHERE id = $1 FOR NO KEY UPDATE",
      [owned!.id],
    );
    const deletion = rights.deleteAccount({ userId: id, password });
    let workspaceWaiting = 0;
    let userWaiting = 0;
    let attempts: Promise<PromiseSettledResult<unknown>[]> | undefined;
    try {
      for (let i = 0; i < 200 && !workspaceWaiting; i++) {
        const r = await pool.query(
          `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%from "workspaces"%' AND query ILIKE '%for no key update%'`,
        );
        workspaceWaiting = r.rows[0].n;
        if (!workspaceWaiting)
          await new Promise((resolve) => setTimeout(resolve, 50));
      }
      attempts = Promise.allSettled([
        createWorkspaceService({ db }).create({ actorId: id, name: "late" }),
        addMember(db, {
          actorId: owner,
          workspaceId: other!.id,
          userId: id,
          role: "member",
        }),
      ]);
      for (let i = 0; i < 100 && userWaiting < 2; i++) {
        const r = await pool.query(
          `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%from "user"%' AND query ILIKE '%for update%'`,
        );
        userWaiting = r.rows[0].n;
        if (userWaiting < 2)
          await new Promise((resolve) => setTimeout(resolve, 50));
      }
    } finally {
      await blocker.query("ROLLBACK");
      blocker.release();
    }
    await deletion;
    const results = await attempts!;
    expect(workspaceWaiting).toBeGreaterThan(0);
    expect(userWaiting).toBe(2);
    expect(results.every((r) => r.status === "rejected")).toBe(true);
    expect(
      await db.select().from(members).where(eq(members.userId, id)),
    ).toHaveLength(0);
  }, 30000);
});
