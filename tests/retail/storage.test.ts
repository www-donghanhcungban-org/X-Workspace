import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  members,
  retailChannels,
  retailRegionGrants,
  retailRegions,
  retailStoreChannels,
  retailStoreGrants,
  retailStores,
  workspaces,
} from "@/src/db/schema";
import {
  createTestDb,
  MIGRATIONS,
  readDownSql,
  seedTestUsers,
} from "../db/helpers";
import { JOURNAL, journalWhens, TAGS } from "../db/migration-fixtures";

let t: Awaited<ReturnType<typeof createTestDb>>;
let a: string;
let b: string;
let regionA: string;
let regionB: string;
let storeA: string;
let storeB: string;
let channelA: string;
let channelB: string;

beforeEach(async () => {
  t = await createTestDb();
  await seedTestUsers(t.db, ["member-a", "member-b"]);
  const ws = await t.db
    .insert(workspaces)
    .values([{ name: "A" }, { name: "B" }])
    .returning();
  a = ws[0]!.id;
  b = ws[1]!.id;
  await t.db.insert(members).values([
    { workspaceId: a, userId: "member-a", role: "member" },
    { workspaceId: b, userId: "member-b", role: "member" },
  ]);
  const regions = await t.db
    .insert(retailRegions)
    .values([
      { workspaceId: a, code: "north", name: "Bắc" },
      { workspaceId: b, code: "north", name: "Bắc" },
    ])
    .returning();
  regionA = regions[0]!.id;
  regionB = regions[1]!.id;
  const stores = await t.db
    .insert(retailStores)
    .values([
      { workspaceId: a, regionId: regionA, code: "shop", name: "Cửa hàng" },
      { workspaceId: b, regionId: regionB, code: "shop", name: "Cửa hàng" },
    ])
    .returning();
  storeA = stores[0]!.id;
  storeB = stores[1]!.id;
  const channels = await t.db
    .insert(retailChannels)
    .values([
      { workspaceId: a, code: "online", name: "Trực tuyến" },
      { workspaceId: b, code: "online", name: "Trực tuyến" },
    ])
    .returning();
  channelA = channels[0]!.id;
  channelB = channels[1]!.id;
});
afterEach(async () => {
  await t.client.close();
});

describe("lưu trữ phạm vi cửa hàng", () => {
  it("[F-007/AC-01] mã giống nhau khác workspace hợp lệ, trong workspace không trùng", async () => {
    expect(await t.db.select().from(retailRegions)).toHaveLength(2);
    for (const table of [retailRegions, retailStores, retailChannels]) {
      const code =
        table === retailRegions
          ? "north"
          : table === retailStores
            ? "shop"
            : "online";
      await expect(
        t.db.insert(table).values({ workspaceId: a, code, name: "Trùng" }),
      ).rejects.toThrow();
    }
  });

  it("hai yêu cầu tạo cùng mã trong workspace chỉ ghi một cửa hàng", async () => {
    const create = () =>
      t.db
        .insert(retailStores)
        .values({ workspaceId: a, code: "parallel", name: "Cửa hàng" });
    const results = await Promise.allSettled([create(), create()]);
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === "rejected"),
    ).toHaveLength(1);
    expect(
      (await t.db.select().from(retailStores)).filter(
        (row) => row.code === "parallel",
      ),
    ).toHaveLength(1);
  });

  it("[F-007/AC-02] từ chối mã sai, tên trắng và tên quá dài", async () => {
    for (const table of [retailRegions, retailStores, retailChannels]) {
      for (const code of ["", "UPPER", "a_b", "x".repeat(65)]) {
        await expect(
          t.db.insert(table).values({ workspaceId: a, code, name: "Tên" }),
        ).rejects.toThrow();
      }
      for (const name of ["", "   ", "\t\n", "x".repeat(121)]) {
        await expect(
          t.db.insert(table).values({ workspaceId: a, code: "valid", name }),
        ).rejects.toThrow();
      }
    }
  });

  it("[F-007/AC-03] liên kết cùng workspace không được trùng", async () => {
    const link = { workspaceId: a, storeId: storeA, channelId: channelA };
    await t.db.insert(retailStoreChannels).values(link);
    await expect(
      t.db.insert(retailStoreChannels).values(link),
    ).rejects.toThrow();
    expect(await t.db.select().from(retailStoreChannels)).toHaveLength(1);
  });

  it("[F-007/AC-04] chặn liên kết vùng và kênh chéo workspace", async () => {
    await expect(
      t.db.insert(retailStores).values({
        workspaceId: a,
        regionId: regionB,
        code: "bad",
        name: "Sai",
      }),
    ).rejects.toThrow();
    await expect(
      t.db
        .insert(retailStoreChannels)
        .values({ workspaceId: a, storeId: storeA, channelId: channelB }),
    ).rejects.toThrow();
    await expect(
      t.db
        .insert(retailStoreChannels)
        .values({ workspaceId: a, storeId: storeB, channelId: channelA }),
    ).rejects.toThrow();
    expect(await t.db.select().from(retailStoreChannels)).toHaveLength(0);
  });

  it("liên kết sai làm rollback cả giao dịch, không để vùng mồ côi", async () => {
    await expect(
      t.db.transaction(async (tx) => {
        await tx
          .insert(retailRegions)
          .values({ workspaceId: a, code: "new", name: "Mới" });
        await tx.insert(retailStores).values({
          workspaceId: a,
          regionId: regionB,
          code: "bad",
          name: "Sai",
        });
      }),
    ).rejects.toThrow();
    expect(
      (await t.db.select().from(retailRegions)).some((r) => r.code === "new"),
    ).toBe(false);
  });

  it("không xóa vùng đang được cửa hàng dùng", async () => {
    await expect(
      t.db.delete(retailRegions).where(eq(retailRegions.id, regionA)),
    ).rejects.toThrow();
    expect(
      (await t.db.select().from(retailStores)).some((s) => s.id === storeA),
    ).toBe(true);
  });

  it("[F-007/AC-05] gán cùng workspace không trùng và gỡ thành viên xóa gán", async () => {
    const storeGrant = { workspaceId: a, userId: "member-a", storeId: storeA };
    const regionGrant = {
      workspaceId: a,
      userId: "member-a",
      regionId: regionA,
    };
    await t.db.insert(retailStoreGrants).values(storeGrant);
    await t.db.insert(retailRegionGrants).values(regionGrant);
    await expect(
      t.db.insert(retailStoreGrants).values(storeGrant),
    ).rejects.toThrow();
    await expect(
      t.db.insert(retailRegionGrants).values(regionGrant),
    ).rejects.toThrow();
    await t.db.delete(members).where(eq(members.workspaceId, a));
    expect(await t.db.select().from(retailStoreGrants)).toHaveLength(0);
    expect(await t.db.select().from(retailRegionGrants)).toHaveLength(0);
    expect(await t.db.select().from(retailStores)).toHaveLength(2);
  });

  it("[F-007/AC-06] chặn thành viên hoặc tài nguyên chéo workspace", async () => {
    await expect(
      t.db
        .insert(retailStoreGrants)
        .values({ workspaceId: a, userId: "member-b", storeId: storeA }),
    ).rejects.toThrow();
    await expect(
      t.db
        .insert(retailStoreGrants)
        .values({ workspaceId: a, userId: "member-a", storeId: storeB }),
    ).rejects.toThrow();
    await expect(
      t.db
        .insert(retailRegionGrants)
        .values({ workspaceId: a, userId: "member-a", regionId: regionB }),
    ).rejects.toThrow();
    await expect(
      t.db
        .insert(retailRegionGrants)
        .values({ workspaceId: a, userId: "missing", regionId: regionA }),
    ).rejects.toThrow();
  });

  it("[F-007/AC-07] ngừng hoạt động giữ danh mục và liên kết", async () => {
    await t.db
      .insert(retailStoreChannels)
      .values({ workspaceId: a, storeId: storeA, channelId: channelA });
    await t.db
      .update(retailStores)
      .set({ active: false })
      .where(eq(retailStores.id, storeA));
    await t.db
      .update(retailRegions)
      .set({ active: false })
      .where(eq(retailRegions.id, regionA));
    await t.db
      .update(retailChannels)
      .set({ active: false })
      .where(eq(retailChannels.id, channelA));
    expect(
      (await t.db.select().from(retailStores)).find((x) => x.id === storeA)
        ?.active,
    ).toBe(false);
    expect(
      (await t.db.select().from(retailRegions)).find((x) => x.id === regionA)
        ?.active,
    ).toBe(false);
    expect(
      (await t.db.select().from(retailChannels)).find((x) => x.id === channelA)
        ?.active,
    ).toBe(false);
    expect(await t.db.select().from(retailStoreChannels)).toHaveLength(1);
  });

  it("[F-007/AC-08] lùi và áp lại giữ workspace, không giữ dữ liệu của migration", async () => {
    // Lùi từ HEAD để schema và sổ migrator cùng mốc khi có migration mới hơn.
    const index = TAGS.indexOf("0028_retail_scope");
    expect(index).toBeGreaterThanOrEqual(0);
    expect(await journalWhens(t.client)).toEqual(
      JOURNAL.map((entry) => entry.when),
    );
    for (const tag of TAGS.slice(index).reverse())
      await t.client.exec(readDownSql(tag));
    expect(await journalWhens(t.client)).toEqual(
      JOURNAL.slice(0, index).map((entry) => entry.when),
    );
    expect(await t.db.select().from(workspaces)).toHaveLength(2);
    await migrate(t.db, { migrationsFolder: MIGRATIONS });
    expect(await journalWhens(t.client)).toEqual(
      JOURNAL.map((entry) => entry.when),
    );
    expect(await t.db.select().from(retailRegions)).toHaveLength(0);
    expect(await t.db.select().from(retailStores)).toHaveLength(0);
  });

  it("xóa workspace dọn riêng dữ liệu và gán của workspace đó", async () => {
    await t.db
      .insert(retailStoreGrants)
      .values({ workspaceId: a, userId: "member-a", storeId: storeA });
    await t.db.delete(workspaces).where(eq(workspaces.id, a));
    expect((await t.db.select().from(retailStores)).map((x) => x.id)).toEqual([
      storeB,
    ]);
    expect(await t.db.select().from(retailStoreGrants)).toHaveLength(0);
  });
});
