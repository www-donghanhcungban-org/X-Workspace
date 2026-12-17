import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ForbiddenError, NotFoundError } from "@/src/auth/errors";
import {
  members,
  retailRegionGrants,
  retailRegions,
  retailStoreGrants,
  retailStores,
  workspaces,
} from "@/src/db/schema";
import { withRetailStoreScope } from "@/src/retail/scope";
import { createTestDb, seedTestUsers } from "../db/helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
let workspace: string;
let otherWorkspace: string;
let region: string;
let first: string;
let second: string;
let foreignStore: string;

beforeEach(async () => {
  t = await createTestDb();
  await seedTestUsers(t.db, ["admin", "member", "other", "owner"]);
  const ws = await t.db
    .insert(workspaces)
    .values([{ name: "A" }, { name: "B" }])
    .returning();
  workspace = ws[0]!.id;
  otherWorkspace = ws[1]!.id;
  await t.db.insert(members).values([
    { workspaceId: workspace, userId: "owner", role: "owner" },
    { workspaceId: workspace, userId: "admin", role: "admin" },
    { workspaceId: workspace, userId: "member", role: "member" },
    { workspaceId: otherWorkspace, userId: "other", role: "owner" },
  ]);
  region = (
    await t.db
      .insert(retailRegions)
      .values({ workspaceId: workspace, code: "north", name: "Bắc" })
      .returning()
  )[0]!.id;
  const rows = await t.db
    .insert(retailStores)
    .values([
      { workspaceId: workspace, regionId: region, code: "one", name: "Một" },
      { workspaceId: workspace, code: "two", name: "Hai" },
      { workspaceId: otherWorkspace, code: "foreign", name: "Khác" },
    ])
    .returning();
  first = rows[0]!.id;
  second = rows[1]!.id;
  foreignStore = rows[2]!.id;
});
afterEach(async () => {
  await t.client.close();
});

const read = (actorId: string, storeId: string, workspaceId = workspace) =>
  withRetailStoreScope(
    t.db,
    { actorId, workspaceId, storeId, mode: "read" },
    async ({ store }) => store.code,
  );

describe("cổng nội bộ phạm vi cửa hàng", () => {
  it("[F-007/AC-09] owner/admin xem trong workspace; member xem theo gán trực tiếp hoặc vùng", async () => {
    expect(await read("owner", first)).toBe("one");
    expect(await read("admin", second)).toBe("two");
    await t.db
      .insert(retailRegionGrants)
      .values({ workspaceId: workspace, userId: "member", regionId: region });
    await t.db
      .insert(retailStoreGrants)
      .values({ workspaceId: workspace, userId: "member", storeId: second });
    expect(await read("member", first)).toBe("one");
    expect(await read("member", second)).toBe("two");
    await withRetailStoreScope(
      t.db,
      {
        actorId: "member",
        workspaceId: workspace,
        storeId: first,
        mode: "read",
      },
      async (context) => {
        expect(Object.keys(context).sort()).toEqual(["role", "store"]);
        expect(context.store.id).toBe(first);
      },
    );
  });

  it("[F-007/AC-10] không gọi tác vụ cho người ngoài, cửa hàng không được cấp hay khác workspace", async () => {
    const fn = vi.fn();
    for (const [actorId, storeId] of [
      ["other", first],
      ["member", first],
      ["owner", foreignStore],
    ] as const) {
      await expect(
        withRetailStoreScope(
          t.db,
          { actorId, workspaceId: workspace, storeId, mode: "read" },
          fn,
        ),
      ).rejects.toThrow();
    }
    expect(fn).not.toHaveBeenCalled();
    await expect(read("other", first)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(read("member", first)).rejects.toBeInstanceOf(NotFoundError);
    await expect(read("owner", foreignStore)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await t.db
      .insert(retailStoreGrants)
      .values({ workspaceId: workspace, userId: "member", storeId: first });
    expect(await read("member", first)).toBe("one");
    await expect(
      withRetailStoreScope(
        t.db,
        {
          actorId: "member",
          workspaceId: workspace,
          storeId: first,
          mode: "manage",
        },
        fn,
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(fn).not.toHaveBeenCalled();
  });

  it("tác vụ quản lý lỗi được rollback, người có quyền có thể hoàn tất", async () => {
    const input = {
      actorId: "admin",
      workspaceId: workspace,
      storeId: first,
      mode: "manage" as const,
    };
    await expect(
      withRetailStoreScope(t.db, input, async ({ db, store }) => {
        await db
          .update(retailStores)
          .set({ name: "Chưa hoàn tất" })
          .where(eq(retailStores.id, store.id));
        throw new Error("lỗi thử nghiệm");
      }),
    ).rejects.toThrow("lỗi thử nghiệm");
    expect(
      (await t.db.select().from(retailStores)).find((s) => s.id === first)
        ?.name,
    ).toBe("Một");
    await withRetailStoreScope(t.db, input, async ({ db, store }) => {
      await db
        .update(retailStores)
        .set({ name: "Đã đổi" })
        .where(eq(retailStores.id, store.id));
    });
    expect(
      (await t.db.select().from(retailStores)).find((s) => s.id === first)
        ?.name,
    ).toBe("Đã đổi");
  });

  it("[F-007/AC-11] thu hồi, chuyển vùng và gỡ thành viên có hiệu lực ở lần gọi sau", async () => {
    await t.db
      .insert(retailRegionGrants)
      .values({ workspaceId: workspace, userId: "member", regionId: region });
    expect(await read("member", first)).toBe("one");
    await t.db
      .update(retailStores)
      .set({ regionId: null })
      .where(eq(retailStores.id, first));
    await expect(read("member", first)).rejects.toBeInstanceOf(NotFoundError);
    await t.db
      .insert(retailStoreGrants)
      .values({ workspaceId: workspace, userId: "member", storeId: first });
    expect(await read("member", first)).toBe("one");
    await t.db
      .delete(retailStoreGrants)
      .where(eq(retailStoreGrants.storeId, first));
    await expect(read("member", first)).rejects.toBeInstanceOf(NotFoundError);
    await t.db.delete(members).where(eq(members.userId, "member"));
    await expect(read("member", first)).rejects.toBeInstanceOf(ForbiddenError);
  });
});
