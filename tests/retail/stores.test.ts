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
  retailRegions,
  retailRegionGrants,
  retailStores,
  workspaceFeatures,
  workspaces,
} from "@/src/db/schema";
import { FeatureDisabledError } from "@/src/modules/require-feature";
import { createRetailImportService } from "@/src/retail/csv-import";
import { createStoreService } from "@/src/retail/stores";
import { createTestDb, seedTestUsers } from "../db/helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
let svc: ReturnType<typeof createStoreService>;
let a: string, b: string;
const actor = (actorId = "owner", workspaceId = a) => ({
  actorId,
  workspaceId,
});
const data = { code: "hn-1", name: "Hà Nội" };
beforeEach(async () => {
  t = await createTestDb();
  svc = createStoreService(t.db);
  await seedTestUsers(t.db, ["owner", "admin", "member", "other"]);
  const ws = await t.db
    .insert(workspaces)
    .values([{ name: "A" }, { name: "B" }])
    .returning();
  a = ws[0]!.id;
  b = ws[1]!.id;
  await t.db.insert(members).values([
    { workspaceId: a, userId: "owner", role: "owner" },
    { workspaceId: a, userId: "admin", role: "admin" },
    { workspaceId: a, userId: "member", role: "member" },
    { workspaceId: b, userId: "other", role: "owner" },
  ]);
  await t.db.insert(workspaceFeatures).values([
    {
      workspaceId: a,
      featureKey: "retail.stores",
      enabled: true,
      updatedBy: "owner",
    },
    {
      workspaceId: b,
      featureKey: "retail.stores",
      enabled: true,
      updatedBy: "other",
    },
  ]);
});
afterEach(async () => {
  await t.client.close();
});
describe("RET-01", () => {
  it("[F-007/AC-17] tạo mã dùng được cho CSV và không ghi audit trùng", async () => {
    const shop = await svc.create(actor("admin"), { ...data, code: " hn-1 " });
    await expect(svc.create(actor(), data)).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(
      (await t.db.select().from(auditEvents)).map((v) => [
        v.action,
        v.targetId,
      ]),
    ).toEqual([["retail.store_created", shop.id]]);
    await svc.create(actor("other", b), data);
    const csv = createRetailImportService({ db: t.db });
    const input = {
      ...actor(),
      kind: "stock" as const,
      bytes: new TextEncoder().encode(
        "store_code,date,sku,on_hand\nhn-1,2026-01-01,a,0\n",
      ),
    };
    expect((await csv.importCsv(input)).status).toBe("imported");
    expect((await csv.importCsv(input)).status).toBe("duplicate");
  });
  it("[F-007/AC-18] cấp, thu hồi và cách ly workspace", async () => {
    const shop = await svc.create(actor(), data);
    const other = await svc.create(actor("other", b), data);
    const member = actor("member");
    expect((await svc.list(member)).stores).toEqual([]);
    await expect(svc.list(actor("other"))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(svc.create(member, data)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(svc.access(member, shop.id)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(svc.access(actor(), other.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      svc.grant(member, shop.id, "member", true),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      svc.grant(actor(), other.id, "member", true),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      svc.grant(actor(), shop.id, "other", true),
    ).rejects.toBeInstanceOf(NotFoundError);
    await svc.grant(actor("admin"), shop.id, "member", true);
    expect((await svc.access(actor(), shop.id)).people).toMatchObject([
      { id: "member", grant: shop.id },
    ]);
    expect((await svc.list(member)).stores.map((s) => s.id)).toEqual([shop.id]);
    await svc.grant(actor(), shop.id, "member", false);
    expect((await svc.list(member)).stores).toEqual([]);
  });
  it("[F-007/AC-19] module tắt chặn cả thao tác từ trang cũ", async () => {
    const shop = await svc.create(actor(), data);
    await t.db.update(workspaceFeatures).set({ enabled: false });
    for (const op of [
      () => svc.list(actor()),
      () => svc.create(actor(), data),
      () => svc.access(actor(), shop.id),
      () => svc.grant(actor(), shop.id, "member", true),
    ])
      await expect(op()).rejects.toBeInstanceOf(FeatureDisabledError);
  });
  it("từ chối mã sai, tên trống và con trỏ sai; phân trang không lặp", async () => {
    for (const invalid of [
      { code: "-a", name: "A" },
      { ...data, name: " " },
      { ...data, name: "a".repeat(121) },
    ])
      await expect(svc.create(actor(), invalid)).rejects.toBeInstanceOf(
        ValidationError,
      );
    await expect(svc.list(actor(), "bad")).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await t.db.insert(retailStores).values(
      Array.from({ length: 26 }, (_, i) => ({
        workspaceId: a,
        code: "s" + i,
        name: "Shop",
      })),
    );
    const first = await svc.list(actor());
    const last = await svc.list(actor(), first.next!);
    expect(first.stores).toHaveLength(25);
    expect(last.next).toBeNull();
    expect(
      new Set([...first.stores, ...last.stores].map((s) => s.id)).size,
    ).toBe(26);
  });
  it("không dùng quyền vùng đã tắt, giữ quyền trực tiếp đến khi cửa hàng tắt", async () => {
    const [region] = await t.db
      .insert(retailRegions)
      .values({ workspaceId: a, code: "r", name: "R" })
      .returning();
    const shop = await svc.create(actor(), data);
    await t.db.update(retailStores).set({ regionId: region!.id });
    await t.db
      .insert(retailRegionGrants)
      .values({ workspaceId: a, userId: "member", regionId: region!.id });
    const visible = async () => (await svc.list(actor("member"))).stores.length;
    expect(await visible()).toBe(1);
    await t.db.update(retailRegions).set({ active: false });
    expect(await visible()).toBe(0);
    await svc.grant(actor(), shop.id, "member", true);
    expect(await visible()).toBe(1);
    await t.db
      .update(retailStores)
      .set({ active: false })
      .where(eq(retailStores.id, shop.id));
    expect(await visible()).toBe(0);
  });
});

it("FE-FORM-007: gửi lại cùng ý định trả cùng cửa hàng, không cấp lại quyền hoặc ghi audit lần hai", async () => {
  const requestId = "018ce889-0475-7102-92c6-0113e8798e0a";
  const author = { ...actor(), requestId };
  const [first, again] = await Promise.all([
    svc.create(author, data),
    svc.create(author, { ...data, name: " Hà Nội " }),
  ]);
  expect(first).toEqual(again);
  expect(await t.db.select().from(auditEvents)).toHaveLength(1);
  await expect(
    svc.create({ ...actor("admin"), requestId }, data),
  ).rejects.toThrow();
  await expect(svc.create(author, { ...data, code: "hn-2" })).rejects.toThrow();
  await expect(svc.create(author, { ...data, name: "Khác" })).rejects.toThrow();
  await expect(
    svc.create({ ...actor(), requestId: "bad" }, { ...data, code: "hn-2" }),
  ).rejects.toThrow();
  await t.db
    .update(workspaceFeatures)
    .set({ enabled: false })
    .where(eq(workspaceFeatures.workspaceId, a));
  await expect(svc.create(author, data)).rejects.toBeInstanceOf(
    FeatureDisabledError,
  );
  expect(await t.db.select().from(retailStores)).toHaveLength(1);
  expect(await t.db.select().from(auditEvents)).toHaveLength(1);
});
