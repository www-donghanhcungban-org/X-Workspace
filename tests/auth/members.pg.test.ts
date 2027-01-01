import { randomBytes } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  addMember,
  changeRole,
  removeMember,
  type Db,
} from "@/src/auth/members";
import { recordAudit } from "@/src/audit/record";
import * as schema from "@/src/db/schema";
import { account, members, user, workspaces } from "@/src/db/schema";
import { hashPassword } from "@/src/auth/password";
import { createLoginThrottle } from "@/src/auth/throttle";
import { createAccountRightsService } from "@/src/retention/account";
import {
  createKnowledgeService,
  MAX_ALIASES_PER_PROJECT,
  MAX_PROJECTS_PER_WORKSPACE,
} from "@/src/knowledge/service";
import { createWorkspaceService } from "@/src/workspaces/service";

import { MIGRATIONS } from "../db/helpers";
import { dropTestDatabase } from "../helpers/drop-test-db";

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
    await dropTestDatabase(ADMIN_URL, dbName);
  });

  it("AUD-CODE-101: chỉ một khoá nhận suất cuối, gửi lại không tốn suất", async () => {
    const actorId = "limit-race";
    await db.insert(user).values({
      id: actorId,
      name: actorId,
      email: "limit@example.test",
      emailVerified: false,
    });
    const service = createWorkspaceService({ db });
    const first = { actorId, name: "first", requestId: crypto.randomUUID() };
    const simultaneous = await Promise.all(
      Array.from({ length: 8 }, () => service.create(first)),
    );
    expect(new Set(simultaneous.map((row) => row.id)).size).toBe(1);
    for (let i = 1; i < 19; i++)
      await service.create({ actorId, name: "seed" });
    const inputs = Array.from({ length: 8 }, () => ({
      actorId,
      name: "last-slot",
      requestId: crypto.randomUUID(),
    }));
    const results = await Promise.allSettled(
      inputs.map((input) => service.create(input)),
    );
    const winners = results.filter((r) => r.status === "fulfilled");
    expect(winners).toHaveLength(1);
    for (const r of results)
      if (r.status === "rejected")
        expect(r.reason).toMatchObject({ reason: "workspace_limit" });
    const winner = inputs[results.indexOf(winners[0]!)]!;
    const repeats = await Promise.all(inputs.map(() => service.create(winner)));
    for (const result of repeats) expect(result).toEqual(winners[0]!.value);
    expect(await service.listForUser(actorId)).toHaveLength(20);
    expect(
      await db
        .select()
        .from(workspaces)
        .where(eq(workspaces.name, "last-slot")),
    ).toHaveLength(1);
  });

  async function freshWorkspace() {
    await db
      .insert(user)
      .values(
        ["o1", "o2"].map((id) => ({
          id,
          name: id,
          email: `${id}@example.test`,
          emailVerified: false,
        })),
      )
      .onConflictDoNothing();
    const [ws] = await db.insert(workspaces).values({ name: "W" }).returning();
    await db.insert(members).values([
      { workspaceId: ws!.id, userId: "o1", role: "owner" },
      { workspaceId: ws!.id, userId: "o2", role: "owner" },
    ]);
    return ws!.id;
  }

  // AUD-CODE-007: chặn INSERT sau bước đọc. Trước sửa cả hai đã đọc
  // cùng trạng thái. Sau sửa lượt thứ hai phải chờ khoá workspace.
  async function raceWrites(
    first: () => Promise<unknown>,
    second: () => Promise<unknown>,
  ) {
    const blocker = await pool.connect();
    try {
      await blocker.query("begin");
      await blocker.query("lock table projects, project_aliases in share mode");
      const results = Promise.allSettled([first(), second()]);
      await vi.waitFor(
        async () => {
          const { rows } =
            await pool.query(`select count(*)::int as waiting from pg_stat_activity
          where datname=current_database() and wait_event_type='Lock'`);
          expect(rows[0].waiting).toBe(2);
        },
        { timeout: 5000, interval: 20 },
      );
      await blocker.query("commit");
      return await results;
    } finally {
      blocker.release(true);
    }
  }

  it("AUD-CODE-120 gửi lại không tái tạo ID khi xoá vừa hoàn tất", async () => {
    const workspaceId = await freshWorkspace();
    const svc = createKnowledgeService({ db });
    const actor = { workspaceId, actorId: "o1" };
    const input = { ...actor, name: "Gốc", requestId: crypto.randomUUID() };
    const project = await svc.createProject(input);
    const client = await pool.connect();
    try {
      await client.query("begin");
      // Chặn chính lượt đọc projects cho tới khi cả xoá và dấu xoá đã commit.
      await client.query("lock table projects in access exclusive mode");
      const tx = drizzle(client, { schema }) as unknown as Db;
      await tx
        .delete(schema.projects)
        .where(eq(schema.projects.id, project.id));
      await recordAudit(tx, {
        ...actor,
        action: "data.erased",
        targetType: "project",
        targetId: project.id,
      });
      const retry = Promise.allSettled([svc.createProject(input)]);
      await vi.waitFor(
        async () => {
          const { rows } =
            await pool.query(`select 1 from pg_locks where relation='projects'::regclass
          and database=(select oid from pg_database where datname=current_database())
          and mode='AccessShareLock' and not granted`);
          expect(rows).toHaveLength(1);
        },
        { timeout: 5000, interval: 20 },
      );
      await client.query("commit");
      const [result] = await retry;
      expect(await svc.list(actor)).toEqual([]);
      expect(result).toMatchObject({
        status: "rejected",
        reason: { reason: "project_erased" },
      });
    } finally {
      client.release(true);
    }
  });

  it("FE-FORM-007 tám lần tạo dự án đồng thời cùng khoá trả một dự án", async () => {
    const workspaceId = await freshWorkspace();
    const svc = createKnowledgeService({ db });
    const actor = { workspaceId, actorId: "o1" };
    const input = { ...actor, name: "Gốc", requestId: crypto.randomUUID() };
    const results = await Promise.all(
      Array.from({ length: 8 }, () => svc.createProject(input)),
    );
    expect(results).toEqual(Array(8).fill(results[0]));
    expect(await svc.list(actor)).toEqual([{ ...results[0], aliases: [] }]);
  });
  it.each(["project_limit", "alias_limit", "name_taken"] as const)(
    "AUD-CODE-007: hai người ghi song song, chỉ một người thành công (%s)",
    async (reason) => {
      const workspaceId = await freshWorkspace();
      const svc = createKnowledgeService({ db });
      const base = { workspaceId, actorId: "o1" };
      const { id: projectId } = await svc.createProject({
        ...base,
        name: "Gốc",
      });
      if (reason === "project_limit") {
        await db.insert(schema.projects).values(
          Array.from({ length: MAX_PROJECTS_PER_WORKSPACE - 2 }, (_, i) => ({
            workspaceId,
            name: "p" + i,
            nameKey: "p" + i,
          })),
        );
      }
      if (reason === "alias_limit") {
        await db.insert(schema.projectAliases).values(
          Array.from({ length: MAX_ALIASES_PER_PROJECT - 1 }, (_, i) => ({
            workspaceId,
            projectId,
            alias: "a" + i,
            aliasKey: "a" + i,
          })),
        );
      }
      const other = { workspaceId, actorId: "o2" };
      const results = await raceWrites(
        () =>
          reason === "alias_limit"
            ? svc.addAlias({ ...base, projectId, alias: "Một" })
            : svc.createProject({ ...base, name: "Một" }),
        () =>
          reason === "project_limit"
            ? svc.createProject({ ...other, name: "Hai" })
            : svc.addAlias({
                ...other,
                projectId,
                alias: reason === "alias_limit" ? "Hai" : "MỘT",
              }),
      );
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const failed = results.find((r) => r.status === "rejected");
      expect(failed?.reason).toMatchObject({
        reason:
          reason === "name_taken"
            ? expect.stringMatching(/^(alias|name)_taken$/)
            : reason,
      });
    },
  );

  it.each(["project", "alias"] as const)(
    "AUD-CODE-113: từ chối trước khi chờ và sau khi bị hạ quyền (%s)",
    async (kind) => {
      const workspaceId = await freshWorkspace();
      const writer = await pool.connect();
      const blocker = await pool.connect();
      try {
        const svc = createKnowledgeService({
          db: drizzle(writer, { schema }) as unknown as Db,
        });
        const base = { workspaceId, actorId: "o2" };
        const { id: projectId } = await svc.createProject({
          ...base,
          name: "Gốc",
        });
        const write = () =>
          kind === "project"
            ? svc.createProject({ ...base, name: "Mới" })
            : svc.addAlias({ ...base, projectId, alias: "Mới" });
        const lock = async () => {
          await blocker.query("begin");
          await blocker.query(
            "select id from workspaces where id=$1 for no key update",
            [workspaceId],
          );
        };
        await lock();
        await blocker.query(
          "update members set role='member' where workspace_id=$1 and user_id='o2'",
          [workspaceId],
        );
        // Giao dịch hạ quyền chưa commit. Lượt ghi thấy quyền cũ rồi phải chờ.
        const result = Promise.allSettled([write()]);
        await vi.waitFor(
          async () => {
            const { rows } =
              await pool.query(`select count(*)::int as waiting from pg_stat_activity
            where datname=current_database() and wait_event_type='Lock'`);
            expect(rows[0].waiting).toBe(1);
          },
          { timeout: 5000, interval: 20 },
        );
        await blocker.query("commit");
        expect(await result).toMatchObject([
          { status: "rejected", reason: { code: "forbidden" } },
        ]);

        // Đã là member: không được chạm khoá dù workspace đang bận.
        await lock();
        await writer.query("set lock_timeout='500ms'");
        await expect(write()).rejects.toMatchObject({ code: "forbidden" });
      } finally {
        blocker.release(true);
        writer.release(true);
      }
    },
  );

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
        throttle: createLoginThrottle({
          db,
          secret: "k".repeat(40),
          purpose: "delete-account",
        }),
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
  it("xóa tài khoản đồng thời tạo workspace không được để owner mồ côi [AUD-SEC-006]", async () => {
    const id = `race-${randomBytes(5).toString("hex")}`;
    const password = "mat-khau-thu-nghiem-123";
    await db.insert(user).values({
      id,
      name: id,
      email: `${id}@example.test`,
      emailVerified: false,
    });
    await db.insert(account).values({
      id: `account-${id}`,
      accountId: id,
      providerId: "credential",
      userId: id,
      password: await hashPassword(password),
      updatedAt: new Date(),
    });
    const rights = createAccountRightsService({
      db,
      evidence: {
        releaseFiles: async () => ({ files: 0 }),
        sweepOrphanBlobs: async () => ({ blobs: 0, files: 0 }),
      },
      throttle: createLoginThrottle({
        db,
        secret: "k".repeat(40),
        purpose: "delete-account",
      }),
    });
    const blocker = await pool.connect();
    let deletion: Promise<unknown> | undefined;
    let creation: Promise<unknown> | undefined;
    try {
      await blocker.query(
        `create function test_pause_user_delete() returns trigger language plpgsql as $$ begin perform pg_advisory_xact_lock(191632); return old; end $$`,
      );
      await blocker.query(
        `create trigger test_pause_user_delete before delete on "user" for each row execute function test_pause_user_delete()`,
      );
      await blocker.query("select pg_advisory_lock(191632)");
      deletion = rights.deleteAccount({ userId: id, password });
      // Trigger nằm ngay trước DELETE user: bảo đảm kiểm membership cuối đã hoàn tất.
      await vi.waitFor(
        async () => {
          const result = await pool.query(
            "select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event = 'advisory'",
          );
          expect(result.rows[0].n).toBeGreaterThan(0);
        },
        { timeout: 10000, interval: 30 },
      );
      creation = createWorkspaceService({ db }).create({
        actorId: id,
        name: "Race workspace",
      });
      // Nếu tạo bị khóa bởi giao dịch xóa thì thả rào để cả hai hoàn tất.
      await Promise.race([
        creation.then(
          () => undefined,
          () => undefined,
        ),
        new Promise<void>((resolve) => setTimeout(resolve, 200)),
      ]);
      await blocker.query("select pg_advisory_unlock(191632)");
      const results = await Promise.allSettled([deletion, creation]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const orphan = await pool.query(
        'select count(*)::int as n from members m left join "user" u on u.id = m.user_id where m.user_id = $1 and u.id is null',
        [id],
      );
      expect(orphan.rows[0].n).toBe(0);
    } finally {
      await blocker.query("select pg_advisory_unlock(191632)");
      await Promise.allSettled([
        ...(deletion ? [deletion] : []),
        ...(creation ? [creation] : []),
      ]);
      await blocker.query(
        'drop trigger if exists test_pause_user_delete on "user"',
      );
      await blocker.query("drop function if exists test_pause_user_delete()");
      blocker.release();
    }
  }, 30000);

  it("xóa tài khoản đồng thời thêm thành viên không để membership mồ côi [AUD-SEC-006]", async () => {
    const suffix = randomBytes(5).toString("hex");
    const id = `target-${suffix}`;
    const owner = `owner-${suffix}`;
    const password = "mat-khau-thu-nghiem-123";
    await db.insert(user).values(
      [id, owner].map((v) => ({
        id: v,
        name: v,
        email: `${v}@example.test`,
        emailVerified: false,
      })),
    );
    await db.insert(account).values({
      id: `account-${id}`,
      accountId: id,
      providerId: "credential",
      userId: id,
      password: await hashPassword(password),
      updatedAt: new Date(),
    });
    const ws = await createWorkspaceService({ db }).create({
      actorId: owner,
      name: "Workspace add race",
    });
    const rights = createAccountRightsService({
      db,
      evidence: {
        releaseFiles: async () => ({ files: 0 }),
        sweepOrphanBlobs: async () => ({ blobs: 0, files: 0 }),
      },
      throttle: createLoginThrottle({
        db,
        secret: "k".repeat(40),
        purpose: "delete-account",
      }),
    });
    const blocker = await pool.connect();
    let deletion: Promise<unknown> | undefined;
    let addition: Promise<unknown> | undefined;
    try {
      await blocker.query(
        `create function test_pause_user_delete() returns trigger language plpgsql as $$ begin perform pg_advisory_xact_lock(191632); return old; end $$`,
      );
      await blocker.query(
        `create trigger test_pause_user_delete before delete on "user" for each row execute function test_pause_user_delete()`,
      );
      await blocker.query("select pg_advisory_lock(191632)");
      deletion = rights.deleteAccount({ userId: id, password });
      await vi.waitFor(
        async () => {
          const result = await pool.query(
            "select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event = 'advisory'",
          );
          expect(result.rows[0].n).toBeGreaterThan(0);
        },
        { timeout: 10000, interval: 30 },
      );
      addition = addMember(db, {
        actorId: owner,
        workspaceId: ws.id,
        userId: id,
        role: "member",
      });
      await Promise.race([
        addition.then(
          () => undefined,
          () => undefined,
        ),
        new Promise<void>((resolve) => setTimeout(resolve, 200)),
      ]);
      await blocker.query("select pg_advisory_unlock(191632)");
      const results = await Promise.allSettled([deletion, addition]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const orphan = await pool.query(
        'select count(*)::int as n from members m left join "user" u on u.id = m.user_id where m.user_id = $1 and u.id is null',
        [id],
      );
      expect(orphan.rows[0].n).toBe(0);
    } finally {
      await blocker.query("select pg_advisory_unlock(191632)");
      await Promise.allSettled([
        ...(deletion ? [deletion] : []),
        ...(addition ? [addition] : []),
      ]);
      await blocker.query(
        'drop trigger if exists test_pause_user_delete on "user"',
      );
      await blocker.query("drop function if exists test_pause_user_delete()");
      blocker.release();
    }
  }, 30000);
});
