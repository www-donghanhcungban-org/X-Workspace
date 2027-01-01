import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { fileSha256Of } from "@/src/actions/text-hash";
import { ForbiddenError } from "@/src/auth/errors";
import {
  auditEvents,
  members,
  retailImportBatches,
  retailSalesDaily,
  retailStockDaily,
  retailStores,
  workspaceFeatures,
  workspaces,
} from "@/src/db/schema";
import { FeatureDisabledError } from "@/src/modules/require-feature";
import { createRetailImportService } from "@/src/retail/csv-import";
import { createTestDb, seedTestUsers } from "../db/helpers";

const NOW = new Date("2026-12-14T10:00:00Z");
const enc = (s: string) => new TextEncoder().encode(s);
const SALES_H = "store_code,date,sku,quantity,revenue\n";
const STOCK_H = "store_code,date,sku,on_hand\n";

let t: Awaited<ReturnType<typeof createTestDb>>;
let a: string;
let b: string;
let storeA: string;
let svc: ReturnType<typeof createRetailImportService>;

beforeEach(async () => {
  t = await createTestDb();
  await seedTestUsers(t.db, ["owner", "admin", "member", "owner-b"]);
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
    { workspaceId: b, userId: "owner-b", role: "owner" },
  ]);
  const stores = await t.db
    .insert(retailStores)
    .values([
      { workspaceId: a, code: "shop-a", name: "Shop A" },
      { workspaceId: a, code: "shop-off", name: "Đóng", active: false },
      { workspaceId: b, code: "shop-b", name: "Shop B" },
    ])
    .returning();
  storeA = stores[0]!.id;
  await t.db.insert(workspaceFeatures).values({
    workspaceId: a,
    featureKey: "retail.stores",
    enabled: true,
    updatedBy: "owner",
  });
  svc = createRetailImportService({
    db: t.db,
    now: () => NOW,
  });
});
afterEach(async () => {
  await t.client.close();
});

const run = (
  text: string,
  over: Partial<Parameters<typeof svc.importCsv>[0]> = {},
) =>
  svc.importCsv({
    actorId: "owner",
    workspaceId: a,
    kind: "sales",
    bytes: enc(text),
    ...over,
  });
const sales = () => t.db.select().from(retailSalesDaily);
const batches = () => t.db.select().from(retailImportBatches);

describe("nhập CSV doanh số và tồn kho", () => {
  it("BASE-DATA-005: lưu nguyên số đồng VND qua schema đã migrate", async () => {
    const { rows } = await t.client.query(
      `SELECT table_name, column_name, data_type, is_nullable
         FROM information_schema.columns
        WHERE table_schema = 'public' AND column_name ILIKE '%revenue%'`,
    );
    expect(rows).toEqual([
      {
        table_name: "retail_sales_daily",
        column_name: "revenue_vnd",
        data_type: "bigint",
        is_nullable: "NO",
      },
    ]);
    const values = ["-100000000000", "-1", "0", "1", "100000000000"].map(
      BigInt,
    );
    const csv = values
      .map((value, i) => `shop-a,2026-12-13,S${i},1,${value}`)
      .join("\n");
    expect(await run(SALES_H + csv)).toMatchObject({
      status: "imported",
      rowCount: values.length,
    });
    const stored = (await sales()).sort((a, b) => a.sku.localeCompare(b.sku));
    expect(stored.map((row) => row.revenueVnd)).toEqual(values);
    expect(stored.every((row) => row.currency === "VND")).toBe(true);
  });

  it("[F-009/AC-01] tệp hợp lệ lưu trong một lô, ghi audit không chứa nội dung", async () => {
    const text = `${SALES_H}shop-a,2026-12-13,SKU-1,3,150000\nshop-a,2026-12-13,SKU-2,-1,-50000\n`;
    const r = await run(text);
    expect(r).toMatchObject({ status: "imported", rowCount: 2 });
    const rows = await sales();
    expect(
      rows
        .map((x) => [x.sku, x.quantity, x.revenueVnd, x.day, x.storeId])
        .sort(),
    ).toEqual([
      ["SKU-1", 3, BigInt(150000), "2026-12-13", storeA],
      ["SKU-2", -1, BigInt(-50000), "2026-12-13", storeA],
    ]);
    const [batch] = await batches();
    expect(batch).toMatchObject({
      workspaceId: a,
      kind: "sales",
      rowCount: 2,
      createdBy: "owner",
      fileSha256: fileSha256Of(enc(text)),
    });
    expect(rows.every((x) => x.batchId === batch!.id)).toBe(true);
    const audit = await t.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.action, "retail.data_imported"));
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: "owner",
      targetId: batch!.id,
      workspaceId: a,
    });
    expect(audit[0]!.reason).toContain("rows=2");
    expect(JSON.stringify(audit[0])).not.toContain("SKU-1");
  });

  it("[F-009/AC-01] tồn kho lưu vào bảng tồn; admin cũng nhập được", async () => {
    const r = await run(`${STOCK_H}shop-a,2026-12-13,SKU-1,40\n`, {
      kind: "stock",
      actorId: "admin",
    });
    expect(r.status).toBe("imported");
    expect(await t.db.select().from(retailStockDaily)).toMatchObject([
      { sku: "SKU-1", onHand: 40, storeId: storeA },
    ]);
    expect(await sales()).toHaveLength(0);
  });

  it("[F-009/AC-02] nhập lại đúng tệp (kể cả đồng thời) không đổi dữ liệu và không tạo lô thứ hai", async () => {
    const text = `${SALES_H}shop-a,2026-12-13,SKU-1,3,150000\n`;
    const first = await run(text);
    const [again, again2] = await Promise.all([run(text), run(text)]);
    expect(again).toEqual({
      status: "duplicate",
      batchId: (first as { batchId: string }).batchId,
      rowCount: 1,
    });
    expect(again2).toEqual(again);
    expect(await batches()).toHaveLength(1);
    expect(await sales()).toHaveLength(1);
    expect(
      await t.db
        .select()
        .from(auditEvents)
        .where(eq(auditEvents.action, "retail.data_imported")),
    ).toHaveLength(1);
  });

  it("[F-009/AC-02] hai yêu cầu đồng thời với tệp mới chỉ tạo một lô", async () => {
    const text = `${SALES_H}shop-a,2026-12-12,SKU-9,1,1\n`;
    const results = await Promise.all([run(text), run(text), run(text)]);
    expect(results.map((r) => r.status).sort()).toEqual([
      "duplicate",
      "duplicate",
      "imported",
    ]);
    expect(await batches()).toHaveLength(1);
    expect(await sales()).toHaveLength(1);
  });

  it("[F-009/AC-02] cùng nội dung nhưng khác loại là hai lô riêng", async () => {
    // Băm giống nhau chỉ khi byte giống nhau; tệp hợp lệ cho cả hai loại không tồn tại, nên kiểm bằng ràng buộc duy nhất.
    await run(`${SALES_H}shop-a,2026-12-13,S,1,1\n`);
    await run(`${STOCK_H}shop-a,2026-12-13,S,1\n`, { kind: "stock" });
    expect((await batches()).map((x) => x.kind).sort()).toEqual([
      "sales",
      "stock",
    ]);
  });

  it("[F-009/AC-03] dòng sai (cửa hàng lạ, ngừng hoạt động, số sai) → không ghi gì, không ghi băm, báo theo dòng", async () => {
    const text =
      `${SALES_H}` +
      "shop-a,2026-12-13,OK,1,1\n" +
      "ghost,2026-12-13,S,1,1\n" +
      "shop-off,2026-12-13,S,1,1\n" +
      "shop-a,2026-12-13,S,x,1\n";
    const r = await run(text);
    expect(r).toMatchObject({ status: "rejected", fileError: null });
    if (r.status !== "rejected") return;
    // Lỗi cú pháp (dòng 5) được báo trước; lỗi cửa hàng chỉ xét khi cú pháp đã sạch — sửa xong mới thấy tiếp.
    expect(r.errors.map((e) => [e.line, e.column])).toEqual([[5, "quantity"]]);
    expect(await sales()).toHaveLength(0);
    expect(await batches()).toHaveLength(0);

    const fixed = await run(text.replace(",x,", ",1,"));
    expect(fixed).toMatchObject({ status: "rejected", errorCount: 2 });
    if (fixed.status !== "rejected") return;
    expect(fixed.errors).toEqual([
      {
        line: 3,
        column: "store_code",
        reason: "không có cửa hàng đang hoạt động với mã này",
      },
      {
        line: 4,
        column: "store_code",
        reason: "không có cửa hàng đang hoạt động với mã này",
      },
    ]);
    expect(await sales()).toHaveLength(0);
    expect(await batches()).toHaveLength(0);
    // Sau khi sửa tệp, nhập lại thành công (băm lỗi chưa từng được ghi nhận).
    expect(await run(`${SALES_H}shop-a,2026-12-13,OK,1,1\n`)).toMatchObject({
      status: "imported",
    });
  });

  it("[F-009/AC-03] lỗi cả tệp (tiêu đề sai) trả fileError, không ghi gì", async () => {
    const r = await run("store_code,date\nshop-a,2026-12-13\n");
    expect(r).toMatchObject({ status: "rejected", errorCount: 0 });
    expect(r.status === "rejected" && r.fileError).toContain("Tiêu đề");
    expect(await batches()).toHaveLength(0);
  });

  it("[F-009/AC-04] tệp khác có cùng khoá ghi đè giá trị và gắn lô mới; khoá khác giữ nguyên", async () => {
    await run(
      `${SALES_H}shop-a,2026-12-13,S1,1,100\nshop-a,2026-12-13,S2,2,200\n`,
    );
    const second = await run(`${SALES_H}shop-a,2026-12-13,S1,9,900\n`);
    expect(second.status).toBe("imported");
    const rows = Object.fromEntries((await sales()).map((x) => [x.sku, x]));
    expect(rows.S1).toMatchObject({
      quantity: 9,
      revenueVnd: BigInt(900),
      batchId: (second as { batchId: string }).batchId,
    });
    expect(rows.S2).toMatchObject({ quantity: 2, revenueVnd: BigInt(200) });
    expect(await batches()).toHaveLength(2);
  });

  it("[F-009/AC-05] member thường và người ngoài bị từ chối trước khi đọc tệp; không ghi gì", async () => {
    const text = `${SALES_H}shop-a,2026-12-13,S,1,1\n`;
    await expect(run(text, { actorId: "member" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(run(text, { actorId: "owner-b" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(run(text, { actorId: "ai-la" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    // Tệp hỏng cũng bị từ chối quyền trước, không lộ lỗi phân tích cho người không có quyền.
    await expect(run("rác", { actorId: "member" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(await batches()).toHaveLength(0);
  });

  it("[F-009/AC-05] mã cửa hàng của workspace khác bị coi như không tồn tại (cùng lời với mã lạ)", async () => {
    const foreign = await run(`${SALES_H}shop-b,2026-12-13,S,1,1\n`);
    const ghost = await run(`${SALES_H}ghost,2026-12-13,S,1,1\n`);
    expect(foreign).toEqual(ghost);
    expect(foreign).toMatchObject({ status: "rejected", errorCount: 1 });
    expect(await sales()).toHaveLength(0);
    // Owner workspace B nhập vào B (module B chưa bật) → bị chặn; không ghi sang A.
    await expect(
      run(`${SALES_H}shop-b,2026-12-13,S,1,1\n`, {
        actorId: "owner-b",
        workspaceId: b,
      }),
    ).rejects.toBeInstanceOf(FeatureDisabledError);
  });

  it("[F-009/AC-06] module tắt hoặc chưa cho phép → FeatureDisabledError, không lưu gì", async () => {
    await t.db
      .update(workspaceFeatures)
      .set({ enabled: false })
      .where(
        and(
          eq(workspaceFeatures.workspaceId, a),
          eq(workspaceFeatures.featureKey, "retail.stores"),
        ),
      );
    await expect(
      run(`${SALES_H}shop-a,2026-12-13,S,1,1\n`),
    ).rejects.toBeInstanceOf(FeatureDisabledError);
    // Máy chủ không cho phép module (cờ hệ thống loại nó) dù workspace bật cờ.
    await t.db
      .update(workspaceFeatures)
      .set({ enabled: true })
      .where(eq(workspaceFeatures.workspaceId, a));
    const closed = createRetailImportService({
      db: t.db,
      moduleAvailabilityConfig: "core.inbox",
      now: () => NOW,
    });
    await expect(
      closed.importCsv({
        actorId: "owner",
        workspaceId: a,
        kind: "sales",
        bytes: enc(`${SALES_H}shop-a,2026-12-13,S,1,1\n`),
      }),
    ).rejects.toBeInstanceOf(FeatureDisabledError);
    expect(await batches()).toHaveLength(0);
    expect(await sales()).toHaveLength(0);
  });

  it("[F-009/AC-07] tệp rỗng, quá lớn, UTF-8 hỏng → từ chối cả tệp, không lưu gì", async () => {
    for (const bytes of [
      new Uint8Array(),
      new Uint8Array(5 * 1024 * 1024 + 1),
      new Uint8Array([0xff, 0xfe, 0x00]),
    ])
      expect(
        await svc.importCsv({
          actorId: "owner",
          workspaceId: a,
          kind: "sales",
          bytes,
        }),
      ).toMatchObject({ status: "rejected", errorCount: 0 });
    expect(await batches()).toHaveLength(0);
  });

  it("[F-009/AC-07] nhiều dòng (hơn một mẻ ghi) lưu đủ và đúng khoá", async () => {
    const lines = Array.from(
      { length: 2500 },
      (_, i) => `shop-a,2026-12-13,SKU-${i},${i},${i * 10}`,
    );
    const r = await run(SALES_H + lines.join("\n"));
    expect(r).toMatchObject({ status: "imported", rowCount: 2500 });
    expect(await sales()).toHaveLength(2500);
  });

  it("[F-009/AC-01] lỗi giữa chừng khi ghi hoàn tác cả lô", async () => {
    // Ép lỗi ở bước ghi doanh số (sau khi lô đã được tạo trong cùng giao dịch): lô, dòng và audit đều phải lùi.
    const bad = `${SALES_H}shop-a,2026-12-13,S1,1,1\n`;
    const failing = createRetailImportService({
      db: new Proxy(t.db, {
        get(target, prop, receiver) {
          if (prop === "transaction")
            return (fn: (tx: unknown) => Promise<unknown>) =>
              target.transaction(async (tx) => {
                const wrapped = new Proxy(tx, {
                  get(txTarget, txProp, txReceiver) {
                    if (txProp === "insert")
                      return (table: unknown) => {
                        if (table === retailSalesDaily)
                          throw new Error("lỗi giả khi ghi doanh số");
                        return (txTarget as typeof tx).insert(
                          table as typeof retailSalesDaily,
                        );
                      };
                    return Reflect.get(txTarget, txProp, txReceiver);
                  },
                });
                return fn(wrapped);
              });
          return Reflect.get(target, prop, receiver);
        },
      }),
      now: () => NOW,
    });
    await expect(
      failing.importCsv({
        actorId: "owner",
        workspaceId: a,
        kind: "sales",
        bytes: enc(bad),
      }),
    ).rejects.toThrow("lỗi giả khi ghi doanh số");
    expect(await batches()).toHaveLength(0);
    expect(
      await t.db
        .select()
        .from(auditEvents)
        .where(eq(auditEvents.action, "retail.data_imported")),
    ).toHaveLength(0);
    // Sau lỗi, nhập lại bình thường vẫn được (băm chưa bị giữ chỗ).
    expect(await run(bad)).toMatchObject({ status: "imported" });
  });
});
