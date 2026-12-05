import { randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ForbiddenError, NotFoundError } from "@/src/auth/errors";
import { removeMember } from "@/src/auth/members";
import * as schema from "@/src/db/schema";
import {
  members,
  retailRegionGrants,
  retailRegions,
  retailStoreGrants,
  retailStores,
  workspaces,
} from "@/src/db/schema";
import type { Db } from "@/src/db/types";
import { withRetailStoreScope } from "@/src/retail/scope";
import { MIGRATIONS } from "../db/helpers";

// PGlite không tái hiện hai transaction độc lập. CI cấp TEST_DATABASE_URL cho job gate.
const adminUrl = process.env.TEST_DATABASE_URL;
const realDb = adminUrl ? describe : describe.skip;

function latch() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

realDb("thu hồi phạm vi và thao tác cạnh tranh trên PostgreSQL", () => {
  const dbName = `xw_retail_scope_${randomBytes(4).toString("hex")}`;
  let pool: pg.Pool;
  let db: Db;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    await admin.query(`create database ${dbName}`);
    await admin.end();
    const url = new URL(adminUrl!);
    url.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: url.toString(), max: 10 });
    const real = drizzle(pool, { schema });
    await migrate(real, { migrationsFolder: MIGRATIONS });
    db = real as unknown as Db;
  });

  afterAll(async () => {
    await pool.end();
    const admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    await admin.query(`drop database if exists ${dbName} with (force)`);
    await admin.end();
  });

  async function setup() {
    const [workspace] = await db
      .insert(workspaces)
      .values({ name: "W" })
      .returning();
    await db.insert(members).values([
      { workspaceId: workspace!.id, userId: "owner", role: "owner" },
      { workspaceId: workspace!.id, userId: "member", role: "member" },
    ]);
    const [store] = await db
      .insert(retailStores)
      .values({ workspaceId: workspace!.id, code: "shop", name: "Shop" })
      .returning();
    await db.insert(retailStoreGrants).values({
      workspaceId: workspace!.id,
      userId: "member",
      storeId: store!.id,
    });
    return {
      workspaceId: workspace!.id,
      storeId: store!.id,
      actorId: "member",
      mode: "read" as const,
    };
  }

  async function waitBlockedBy(blockerPid: number) {
    for (let i = 0; i < 100; i++) {
      const result = await pool.query<{ n: number }>(
        "select count(*)::int as n from pg_stat_activity where $1 = any(pg_blocking_pids(pid))",
        [blockerPid],
      );
      if (result.rows[0]!.n > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    throw new Error("không thấy transaction chờ khóa workspace");
  }

  it("[F-007/AC-11] thao tác đã có khóa hoàn tất trước khi gỡ thành viên", async () => {
    const input = await setup();
    const entered = latch();
    const finish = latch();
    const first = withRetailStoreScope(db, input, async ({ store }) => {
      entered.resolve();
      await finish.promise;
      return store.code;
    });
    let removal: Promise<void> | undefined;
    try {
      await Promise.race([
        entered.promise,
        first.then(() => {
          throw new Error("callback không chờ");
        }),
      ]);
      const blocker = await pool.query<{ pid: number }>(
        "select pid from pg_stat_activity where datname=current_database() and state='idle in transaction' and query like '%retail_stores%'",
      );
      expect(blocker.rows).toHaveLength(1);
      removal = removeMember(db, {
        actorId: "owner",
        workspaceId: input.workspaceId,
        targetUserId: "member",
      });
      await waitBlockedBy(blocker.rows[0]!.pid);
    } finally {
      finish.resolve();
    }
    expect(await first).toBe("shop");
    expect(removal).toBeDefined();
    await removal;
    await expect(
      withRetailStoreScope(db, input, async () => "không được gọi"),
    ).rejects.toBeInstanceOf(ForbiddenError);
  }, 15_000);

  it("[F-007/AC-11] gỡ thành viên có khóa trước thì thao tác chờ và bị từ chối", async () => {
    const input = await setup();
    const client = await pool.connect();
    let committed = false;
    try {
      await client.query("begin");
      await client.query(
        "select id from workspaces where id=$1 for no key update",
        [input.workspaceId],
      );
      const pid = (
        await client.query<{ pid: number }>("select pg_backend_pid() as pid")
      ).rows[0]!.pid;
      await client.query(
        "delete from members where workspace_id=$1 and user_id=$2",
        [input.workspaceId, "member"],
      );
      let called = false;
      const operation = withRetailStoreScope(db, input, async () => {
        called = true;
      });
      const denied = expect(operation).rejects.toBeInstanceOf(ForbiddenError);
      try {
        await waitBlockedBy(pid);
      } finally {
        await client.query("commit");
        committed = true;
      }
      await denied;
      expect(called).toBe(false);
    } finally {
      if (!committed) await client.query("rollback");
      client.release();
    }
  }, 15_000);

  it("[F-007/AC-11] chuyển vùng có khóa chờ lượt đọc trước rồi thu hồi phạm vi vùng", async () => {
    const input = await setup();
    const [region] = await db
      .insert(retailRegions)
      .values({ workspaceId: input.workspaceId, code: "north", name: "Bắc" })
      .returning();
    await db
      .update(retailStores)
      .set({ regionId: region!.id })
      .where(eq(retailStores.id, input.storeId));
    await db
      .delete(retailStoreGrants)
      .where(eq(retailStoreGrants.storeId, input.storeId));
    await db.insert(retailRegionGrants).values({
      workspaceId: input.workspaceId,
      userId: "member",
      regionId: region!.id,
    });
    const entered = latch();
    const finish = latch();
    const first = withRetailStoreScope(db, input, async ({ store }) => {
      entered.resolve();
      await finish.promise;
      return store.code;
    });
    let move: Promise<void> | undefined;
    try {
      await Promise.race([
        entered.promise,
        first.then(() => {
          throw new Error("callback không chờ");
        }),
      ]);
      const blocker = await pool.query<{ pid: number }>(
        "select pid from pg_stat_activity where datname=current_database() and state='idle in transaction' and query like '%retail_stores%'",
      );
      expect(blocker.rows).toHaveLength(1);
      move = db.transaction(async (tx) => {
        await tx
          .select({ id: workspaces.id })
          .from(workspaces)
          .where(eq(workspaces.id, input.workspaceId))
          .for("no key update");
        await tx
          .update(retailStores)
          .set({ regionId: null })
          .where(eq(retailStores.id, input.storeId));
      });
      await waitBlockedBy(blocker.rows[0]!.pid);
    } finally {
      finish.resolve();
    }
    expect(await first).toBe("shop");
    expect(move).toBeDefined();
    await move;
    await expect(
      withRetailStoreScope(db, input, async () => "không được gọi"),
    ).rejects.toBeInstanceOf(NotFoundError);
  }, 15_000);
});
