import { randomBytes } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getRole, removeMember } from "@/src/auth/members";
import { NotFoundError, ValidationError } from "@/src/auth/errors";
import * as schema from "@/src/db/schema";
import {
  members,
  retailStoreGrants,
  retailStores,
  workspaces,
} from "@/src/db/schema";
import type { Db } from "@/src/db/types";
import { createRetailImportService } from "@/src/retail/csv-import";
import { FeatureDisabledError } from "@/src/modules/require-feature";
import { setRetailGrant } from "@/src/retail/grants";
import { createStoreService } from "@/src/retail/stores";
import { MIGRATIONS, seedTestUsers } from "../db/helpers";
import { dropTestDatabase } from "../helpers/drop-test-db";

const adminUrl = process.env.TEST_DATABASE_URL;
const realDb = adminUrl ? describe : describe.skip;

// CI cấp Postgres thật: PGlite không chạy hai transaction độc lập để chứng minh race.
realDb("gỡ thành viên cạnh tranh cấp phạm vi", () => {
  const dbName = `xw_retail_grants_${randomBytes(4).toString("hex")}`;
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
    await seedTestUsers(db, ["owner", "member"]);
  });
  afterAll(async () => {
    await pool.end();
    await dropTestDatabase(adminUrl, dbName);
  });

  it("FE-FORM-007: tạo đồng thời cùng khóa chỉ ghi một cửa hàng và một sự kiện", async () => {
    const [ws] = await db
      .insert(workspaces)
      .values({ name: "Gửi lại" })
      .returning();
    const workspaceId = ws!.id;
    await db
      .insert(members)
      .values({ workspaceId, userId: "owner", role: "owner" });
    await db.insert(schema.workspaceFeatures).values({
      workspaceId,
      featureKey: "retail.stores",
      enabled: true,
      updatedBy: "owner",
    });
    const svc = createStoreService(db);
    const actor = {
      workspaceId,
      actorId: "owner",
      requestId: "018ce889-0475-7102-92c6-0113e8798e0a",
    };
    const data = { code: "hn-1", name: "Hà Nội" };
    const [first, retry] = await Promise.all([
      svc.create(actor, data),
      svc.create(actor, { ...data, name: " Hà Nội " }),
    ]);
    expect(retry).toEqual(first);
    const stores = await db
      .select({ id: retailStores.id })
      .from(retailStores)
      .where(eq(retailStores.workspaceId, workspaceId));
    expect(stores).toEqual([{ id: first.id }]);
    const events = await db
      .select({ targetId: schema.auditEvents.targetId })
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.workspaceId, workspaceId));
    expect(events).toEqual([{ targetId: first.id }]);
  });

  it("[F-007/AC-16] không có gán mồ côi sau gỡ, kể cả cấp song song", async () => {
    for (let i = 0; i < 10; i++) {
      const [workspace] = await db
        .insert(workspaces)
        .values({ name: `W${i}` })
        .returning();
      const workspaceId = workspace!.id;
      await db.insert(members).values([
        { workspaceId, userId: "owner", role: "owner" },
        { workspaceId, userId: "member", role: "member" },
      ]);
      const [store] = await db
        .insert(retailStores)
        .values({ workspaceId, code: "shop", name: "Shop" })
        .returning();
      const [grant, removal] = await Promise.allSettled([
        setRetailGrant(db, {
          workspaceId,
          actorId: "owner",
          userId: "member",
          kind: "store",
          targetId: store!.id,
          enabled: true,
        }),
        removeMember(db, {
          workspaceId,
          actorId: "owner",
          targetUserId: "member",
        }),
      ]);
      expect(removal.status, `lượt ${i}`).toBe("fulfilled");
      if (grant.status === "rejected")
        expect(grant.reason).toBeInstanceOf(NotFoundError);
      expect(await getRole(db, workspaceId, "member")).toBeNull();
      expect(
        await db
          .select()
          .from(retailStoreGrants)
          .where(
            and(
              eq(retailStoreGrants.workspaceId, workspaceId),
              eq(retailStoreGrants.userId, "member"),
            ),
          ),
      ).toEqual([]);
      await expect(
        setRetailGrant(db, {
          workspaceId,
          actorId: "owner",
          userId: "member",
          kind: "store",
          targetId: store!.id,
          enabled: true,
        }),
      ).rejects.toThrow();
    }
  }, 15_000);

  it("[F-007/AC-12] ngừng cửa hàng có khóa trước thì cấp mới chờ và bị từ chối", async () => {
    const [workspace] = await db
      .insert(workspaces)
      .values({ name: "Inactive" })
      .returning();
    const workspaceId = workspace!.id;
    await db.insert(members).values([
      { workspaceId, userId: "owner", role: "owner" },
      { workspaceId, userId: "member", role: "member" },
    ]);
    const [store] = await db
      .insert(retailStores)
      .values({ workspaceId, code: "shop", name: "Shop" })
      .returning();
    const client = await pool.connect();
    let committed = false;
    try {
      await client.query("begin");
      await client.query(
        "select id from workspaces where id=$1 for no key update",
        [workspaceId],
      );
      const pid = (
        await client.query<{ pid: number }>("select pg_backend_pid() as pid")
      ).rows[0]!.pid;
      await client.query("update retail_stores set active=false where id=$1", [
        store!.id,
      ]);
      const grant = setRetailGrant(db, {
        workspaceId,
        actorId: "owner",
        userId: "member",
        kind: "store",
        targetId: store!.id,
        enabled: true,
      });
      const denied = expect(grant).rejects.toBeInstanceOf(ValidationError);
      let blocked = false;
      try {
        for (let i = 0; i < 100; i++) {
          const result = await pool.query<{ n: number }>(
            "select count(*)::int as n from pg_stat_activity where $1 = any(pg_blocking_pids(pid))",
            [pid],
          );
          if (result.rows[0]!.n > 0) {
            blocked = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 30));
        }
        expect(blocked).toBe(true);
      } finally {
        await client.query("commit");
        committed = true;
      }
      await denied;
      expect(
        await db
          .select()
          .from(retailStoreGrants)
          .where(eq(retailStoreGrants.workspaceId, workspaceId)),
      ).toEqual([]);
    } finally {
      if (!committed) await client.query("rollback");
      client.release();
    }
  }, 15_000);

  it("[F-007/AC-19] chặn nhập CSV chờ sau giao dịch tắt module", async () => {
    const [ws] = await db
      .insert(workspaces)
      .values({ name: "CSV" })
      .returning();
    const workspaceId = ws!.id;
    await db
      .insert(members)
      .values({ workspaceId, userId: "owner", role: "owner" });
    await db.insert(schema.workspaceFeatures).values({
      workspaceId,
      featureKey: "retail.stores",
      enabled: true,
      updatedBy: "owner",
    });
    await db
      .insert(retailStores)
      .values({ workspaceId, code: "shop", name: "Shop" });
    const client = await pool.connect();
    try {
      await client.query("begin");
      const pid = (
        await client.query<{ pid: number }>(
          "select pg_backend_pid() as pid from workspaces where id=$1 for no key update",
          [workspaceId],
        )
      ).rows[0]!.pid;
      await client.query(
        "update workspace_features set enabled=false where workspace_id=$1",
        [workspaceId],
      );
      const attempt = createRetailImportService({ db }).importCsv({
        actorId: "owner",
        workspaceId,
        kind: "stock",
        bytes: new TextEncoder().encode(
          "store_code,date,sku,on_hand\nshop,2026-01-01,abc,0\n",
        ),
      });
      const denied =
        expect(attempt).rejects.toBeInstanceOf(FeatureDisabledError);
      let waiting = false;
      try {
        for (let i = 0; i < 100; i++) {
          const result = await pool.query(
            "select 1 from pg_stat_activity where $1 = any(pg_blocking_pids(pid))",
            [pid],
          );
          if (result.rows.length) {
            waiting = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 30));
        }
      } finally {
        await client.query("commit");
      }
      await denied;
      expect(waiting).toBe(true);
      expect(
        await db
          .select()
          .from(schema.retailImportBatches)
          .where(eq(schema.retailImportBatches.workspaceId, workspaceId)),
      ).toEqual([]);
    } finally {
      client.release(true);
    }
  }, 15000);
});
