import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  members,
  retailImportBatches,
  retailSalesDaily,
  retailStockDaily,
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
let storeA: string;
let storeB: string;
let batchA: string;

const SHA = "a".repeat(64);

beforeEach(async () => {
  t = await createTestDb();
  await seedTestUsers(t.db, ["owner-a", "owner-b"]);
  const ws = await t.db
    .insert(workspaces)
    .values([{ name: "A" }, { name: "B" }])
    .returning();
  a = ws[0]!.id;
  b = ws[1]!.id;
  await t.db.insert(members).values([
    { workspaceId: a, userId: "owner-a", role: "owner" },
    { workspaceId: b, userId: "owner-b", role: "owner" },
  ]);
  const stores = await t.db
    .insert(retailStores)
    .values([
      { workspaceId: a, code: "shop", name: "A" },
      { workspaceId: b, code: "shop", name: "B" },
    ])
    .returning();
  storeA = stores[0]!.id;
  storeB = stores[1]!.id;
  batchA = (
    await t.db
      .insert(retailImportBatches)
      .values({
        workspaceId: a,
        kind: "sales",
        fileSha256: SHA,
        sizeBytes: 10,
        rowCount: 1,
        createdBy: "owner-a",
      })
      .returning()
  )[0]!.id;
});
afterEach(async () => {
  await t.client.close();
});

const sale = (over = {}) => ({
  workspaceId: a,
  storeId: storeA,
  day: "2026-12-13",
  sku: "S",
  quantity: 1,
  revenueVnd: BigInt(100),
  batchId: batchA,
  ...over,
});

describe("lưu trữ nhập CSV", () => {
  it("[F-009/AC-08] lùi bỏ ba bảng, giữ workspace và cửa hàng; áp lại thì bảng rỗng", async () => {
    await t.db.insert(retailSalesDaily).values(sale());
    const index = TAGS.indexOf("0033_retail_csv_import");
    expect(index).toBeGreaterThanOrEqual(0);
    for (const tag of TAGS.slice(index).reverse())
      await t.client.exec(readDownSql(tag));
    expect(await journalWhens(t.client)).toEqual(
      JOURNAL.slice(0, index).map((entry) => entry.when),
    );
    expect(await t.db.select().from(workspaces)).toHaveLength(2);
    expect(await t.db.select().from(retailStores)).toHaveLength(2);
    await expect(t.db.select().from(retailSalesDaily)).rejects.toThrow();
    await migrate(t.db, { migrationsFolder: MIGRATIONS });
    expect(await t.db.select().from(retailSalesDaily)).toHaveLength(0);
    expect(await t.db.select().from(retailStockDaily)).toHaveLength(0);
    expect(await t.db.select().from(retailImportBatches)).toHaveLength(0);
  });

  it("lô duy nhất theo (workspace, loại, băm); băm sai định dạng hoặc loại lạ bị từ chối", async () => {
    const batch = (over = {}) => ({
      workspaceId: a,
      kind: "sales",
      fileSha256: SHA,
      sizeBytes: 1,
      rowCount: 1,
      createdBy: "x",
      ...over,
    });
    await expect(
      t.db.insert(retailImportBatches).values(batch()),
    ).rejects.toThrow();
    await expect(
      t.db.insert(retailImportBatches).values(batch({ kind: "stock" })),
    ).resolves.toBeDefined();
    await expect(
      t.db.insert(retailImportBatches).values(batch({ workspaceId: b })),
    ).resolves.toBeDefined();
    for (const bad of [
      batch({ fileSha256: "ABC" }),
      batch({ fileSha256: "A".repeat(64) }),
      batch({ kind: "inventory", fileSha256: "b".repeat(64) }),
      batch({ rowCount: 0, fileSha256: "c".repeat(64) }),
    ])
      await expect(
        t.db.insert(retailImportBatches).values(bad),
      ).rejects.toThrow();
  });

  it("doanh số/tồn không ghi chéo workspace (cửa hàng hoặc lô của workspace khác)", async () => {
    await expect(
      t.db.insert(retailSalesDaily).values(sale({ storeId: storeB })),
    ).rejects.toThrow();
    await expect(
      t.db
        .insert(retailSalesDaily)
        .values(sale({ workspaceId: b, storeId: storeB })),
    ).rejects.toThrow(); // lô của A
    await expect(
      t.db.insert(retailStockDaily).values({
        workspaceId: a,
        storeId: storeB,
        day: "2026-12-13",
        sku: "S",
        onHand: 1,
        batchId: batchA,
      }),
    ).rejects.toThrow();
  });

  it("khoá chính (workspace, cửa hàng, ngày, sku) chặn trùng; tồn âm và sku quá dài bị từ chối", async () => {
    await t.db.insert(retailSalesDaily).values(sale());
    await expect(
      t.db.insert(retailSalesDaily).values(sale()),
    ).rejects.toThrow();
    await expect(
      t.db.insert(retailSalesDaily).values(sale({ sku: "x".repeat(65) })),
    ).rejects.toThrow();
    const stock = (over = {}) => ({
      workspaceId: a,
      storeId: storeA,
      day: "2026-12-13",
      sku: "S",
      onHand: 0,
      batchId: batchA,
      ...over,
    });
    await expect(
      t.db.insert(retailStockDaily).values(stock({ onHand: -1 })),
    ).rejects.toThrow();
    await expect(
      t.db.insert(retailStockDaily).values(stock()),
    ).resolves.toBeDefined();
  });

  it("xoá lô hoặc cửa hàng xoá theo dữ liệu gắn với nó; xoá workspace dọn sạch dữ liệu của nó", async () => {
    await t.db.insert(retailSalesDaily).values(sale());
    await t.db
      .delete(retailImportBatches)
      .where(eq(retailImportBatches.id, batchA));
    expect(await t.db.select().from(retailSalesDaily)).toHaveLength(0);
    const batch2 = (
      await t.db
        .insert(retailImportBatches)
        .values({
          workspaceId: a,
          kind: "sales",
          fileSha256: "d".repeat(64),
          sizeBytes: 5,
          rowCount: 1,
          createdBy: "owner-a",
        })
        .returning()
    )[0]!.id;
    await t.db.insert(retailSalesDaily).values(sale({ batchId: batch2 }));
    await t.db.delete(retailStores).where(eq(retailStores.id, storeA));
    expect(await t.db.select().from(retailSalesDaily)).toHaveLength(0);
    await t.db.insert(retailStores).values({
      workspaceId: a,
      code: "shop2",
      name: "A2",
    });
    await t.db.delete(workspaces).where(eq(workspaces.id, a));
    expect(await t.db.select().from(retailSalesDaily)).toHaveLength(0);
    expect(await t.db.select().from(retailImportBatches)).toHaveLength(0);
    expect(await t.db.select().from(retailStores)).toHaveLength(1);
  });
});

it("DB-MODEL-002: doanh số luôn là VND, lùi rồi nâng lại giữ số tiền", async () => {
  await t.db
    .insert(retailSalesDaily)
    .values(sale({ revenueVnd: BigInt(-100) }));
  const read = () =>
    t.client.query(
      "select revenue_vnd::text as amount, currency from retail_sales_daily",
    );
  const expected = [{ amount: "-100", currency: "VND" }];
  expect((await read()).rows).toEqual(expected);
  for (const code of [null, "USD", "vnd", ""]) {
    await expect(
      t.client.query("update retail_sales_daily set currency = $1", [code]),
    ).rejects.toThrow();
  }
  await t.client.exec(readDownSql("0041_retail_currency"));
  expect(
    (
      await t.client.query(
        "select revenue_vnd::text as amount from retail_sales_daily",
      )
    ).rows,
  ).toEqual([{ amount: "-100" }]);
  await migrate(t.db, { migrationsFolder: MIGRATIONS });
  await migrate(t.db, { migrationsFolder: MIGRATIONS });
  expect((await read()).rows).toEqual(expected);
});

it("0041: psql tiếp tục sau lỗi DROP vẫn giữ sổ và cột cùng nhau", async () => {
  const before = await journalWhens(t.client);
  await t.client.exec(
    "CREATE VIEW retail_sales_export AS SELECT currency FROM retail_sales_daily",
  );
  // psql đọc stdin theo từng lệnh và mặc định tiếp tục nếu một lệnh lỗi.
  const errors: string[] = [];
  const sql = readDownSql("0041_retail_currency").replace(/^--.*$/gm, "");
  for (const statement of sql.split(";").filter((s) => s.trim())) {
    try {
      await t.client.exec(statement);
    } catch (error) {
      errors.push((error as { code: string }).code);
    }
  }
  expect(errors[0]).toBe("2BP01");
  expect(await journalWhens(t.client)).toEqual(before);
  await t.client.exec("SELECT currency FROM retail_sales_daily");
});
