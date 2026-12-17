import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/src/auth/errors";
import {
  auditEvents,
  members,
  retailRegionGrants,
  retailRegions,
  retailStoreGrants,
  retailStores,
  workspaces,
} from "@/src/db/schema";
import { setRetailGrant } from "@/src/retail/grants";
import { createTestDb, seedTestUsers } from "../db/helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
let workspaceId: string;
let storeId: string;
let regionId: string;
let foreignStore: string;

beforeEach(async () => {
  t = await createTestDb();
  await seedTestUsers(t.db, ["admin", "member", "other", "owner"]);
  const ws = await t.db
    .insert(workspaces)
    .values([{ name: "A" }, { name: "B" }])
    .returning();
  workspaceId = ws[0]!.id;
  await t.db.insert(members).values([
    { workspaceId, userId: "owner", role: "owner" },
    { workspaceId, userId: "admin", role: "admin" },
    { workspaceId, userId: "member", role: "member" },
    { workspaceId: ws[1]!.id, userId: "other", role: "owner" },
  ]);
  regionId = (
    await t.db
      .insert(retailRegions)
      .values({ workspaceId, code: "north", name: "Bắc" })
      .returning()
  )[0]!.id;
  const stores = await t.db
    .insert(retailStores)
    .values([
      { workspaceId, code: "a", name: "Shop A" },
      { workspaceId: ws[1]!.id, code: "b", name: "Shop B" },
    ])
    .returning();
  storeId = stores[0]!.id;
  foreignStore = stores[1]!.id;
});
afterEach(async () => {
  await t.client.close();
});

const input = (over = {}) => ({
  workspaceId,
  actorId: "owner",
  userId: "member",
  kind: "store" as const,
  targetId: storeId,
  enabled: true,
  ...over,
});

describe("gán phạm vi bán lẻ", () => {
  it("[F-007/AC-12] owner/admin cấp phạm vi cửa hàng và vùng cho thành viên", async () => {
    await setRetailGrant(t.db, input());
    await setRetailGrant(
      t.db,
      input({ actorId: "admin", kind: "region", targetId: regionId }),
    );
    expect(await t.db.select().from(retailStoreGrants)).toHaveLength(1);
    expect(await t.db.select().from(retailRegionGrants)).toHaveLength(1);
  });

  it("[F-007/AC-13] từ chối người không có quyền, người và tài nguyên khác workspace", async () => {
    for (const actorId of ["member", "other"]) {
      await expect(
        setRetailGrant(t.db, input({ actorId, targetId: "bad" })),
      ).rejects.toBeInstanceOf(ForbiddenError);
    }
    for (const over of [
      { targetId: foreignStore },
      { targetId: "bad" },
      { userId: "other" },
      { userId: "missing" },
    ]) {
      await expect(setRetailGrant(t.db, input(over))).rejects.toBeInstanceOf(
        NotFoundError,
      );
    }
    await expect(
      setRetailGrant(t.db, input({ enabled: "true" })),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await t.db.select().from(retailStoreGrants)).toEqual([]);
    expect(await t.db.select().from(auditEvents)).toEqual([]);
  });

  it("[F-007/AC-14] [F-007/AC-15] lặp không ghi audit; cấp và thu hồi mỗi lần ghi một sự kiện", async () => {
    await setRetailGrant(t.db, input());
    await setRetailGrant(t.db, input());
    await setRetailGrant(t.db, input({ enabled: false }));
    await setRetailGrant(t.db, input({ enabled: false }));
    expect(await t.db.select().from(retailStoreGrants)).toEqual([]);
    const events = await t.db.select().from(auditEvents);
    expect(events.map((event) => event.action).sort()).toEqual([
      "retail.scope_granted",
      "retail.scope_revoked",
    ]);
    expect(JSON.stringify(events)).not.toMatch(/Shop A|Shop B/);
  });

  it("định danh người nhận dài không bị cắt trùng trong audit", async () => {
    const ids = [`${"x".repeat(128)}1`, `${"x".repeat(128)}2`];
    await seedTestUsers(t.db, ids);
    await t.db
      .insert(members)
      .values(
        ids.map((userId) => ({ workspaceId, userId, role: "member" as const })),
      );
    for (const userId of ids) await setRetailGrant(t.db, input({ userId }));
    const events = await t.db.select().from(auditEvents);
    expect(events.map((event) => event.targetId).sort()).toEqual(
      ids
        .map(
          (userId) =>
            `sha256:${createHash("sha256").update(userId, "utf8").digest("hex")}`,
        )
        .sort(),
    );
    expect(new Set(events.map((event) => event.targetId)).size).toBe(2);
    expect(JSON.stringify(events)).not.toContain("x".repeat(128));
  });

  it("[F-007/AC-15] lỗi audit làm rollback thay đổi", async () => {
    await setRetailGrant(t.db, input());
    await t.client
      .exec(`create function reject_retail_audit() returns trigger language plpgsql as $$ begin raise exception 'audit unavailable'; end $$;
      create trigger reject_retail_audit before insert on audit_events for each row execute function reject_retail_audit();`);
    await expect(
      setRetailGrant(t.db, input({ enabled: false })),
    ).rejects.toThrow();
    expect(await t.db.select().from(retailStoreGrants)).toHaveLength(1);
    expect(await t.db.select().from(auditEvents)).toHaveLength(1);
  });

  it("lỗi audit khi cấp không để lại gán mới", async () => {
    await t.client
      .exec(`create function reject_retail_audit() returns trigger language plpgsql as $$ begin raise exception 'audit unavailable'; end $$;
      create trigger reject_retail_audit before insert on audit_events for each row execute function reject_retail_audit();`);
    await expect(setRetailGrant(t.db, input())).rejects.toThrow();
    expect(await t.db.select().from(retailStoreGrants)).toEqual([]);
    expect(await t.db.select().from(auditEvents)).toEqual([]);
  });

  it("không cấp mới cho cửa hàng ngừng hoạt động nhưng có thể thu hồi gán cũ", async () => {
    await setRetailGrant(t.db, input());
    await t.db
      .update(retailStores)
      .set({ active: false })
      .where(eq(retailStores.id, storeId));
    await setRetailGrant(t.db, input());
    await setRetailGrant(t.db, input({ enabled: false }));
    await expect(setRetailGrant(t.db, input())).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(await t.db.select().from(retailStoreGrants)).toEqual([]);
  });

  it("không cấp mới cho vùng ngừng hoạt động nhưng giữ khả năng thu hồi", async () => {
    const region = input({ kind: "region", targetId: regionId });
    await setRetailGrant(t.db, region);
    await t.db
      .update(retailRegions)
      .set({ active: false })
      .where(eq(retailRegions.id, regionId));
    await setRetailGrant(t.db, region);
    await setRetailGrant(
      t.db,
      input({ kind: "region", targetId: regionId, enabled: false }),
    );
    await expect(setRetailGrant(t.db, region)).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(await t.db.select().from(retailRegionGrants)).toEqual([]);
  });
});
