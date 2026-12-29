import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  evidenceItems,
  members,
  searchDocuments,
  workspaceFeatures,
  workspaces,
} from "@/src/db/schema";
import { createMemoryBlobStore } from "@/src/evidence/blob-store";
import { createEvidenceService } from "@/src/evidence/service";
import { rebuildSearchIndex } from "@/src/search/reindex-core";

import { createTestDb, seedTestUsers } from "../db/helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
let store: ReturnType<typeof createMemoryBlobStore>;
let wsA: string;

beforeEach(async () => {
  t = await createTestDb();
  await seedTestUsers(t.db, ["admin"]);
  store = createMemoryBlobStore();
  const [a] = await t.db.insert(workspaces).values({ name: "A" }).returning();
  wsA = a!.id;
  await t.db
    .insert(members)
    .values([{ workspaceId: wsA, userId: "admin", role: "admin" }]);
});
afterEach(async () => {
  await t.client.close();
});

describe("rebuildSearchIndex (DB-SEARCH-001)", () => {
  async function seedDocument(externalId = "seed") {
    return createEvidenceService({ db: t.db, store }).ingestAsSystem({
      workspaceId: wsA,
      source: "document",
      externalId,
      content: "Tài liệu gốc",
      contentType: "text/plain",
      observedAt: new Date("2026-11-22T08:00:00Z"),
    });
  }

  it("AUD-CODE-010 lỗi đọc kho không làm trống chỉ mục đang dùng", async () => {
    await seedDocument();
    const before = await t.db.select().from(searchDocuments);
    expect(before).toHaveLength(1);
    store.get = async () => {
      throw new Error("storage unavailable");
    };
    await expect(rebuildSearchIndex(t.db, store)).rejects.toThrow(
      "storage unavailable",
    );
    expect(await t.db.select().from(searchDocuments)).toEqual(before);
  });

  it("AUD-CODE-010 xoá trong khi đọc không dựng lại mục đã xoá", async () => {
    await seedDocument();
    await seedDocument("second");
    const [first, next] = await t.db
      .select()
      .from(evidenceItems)
      .orderBy(evidenceItems.id);
    await t.db.delete(searchDocuments);
    const get = store.get.bind(store);
    store.get = async (key) => {
      const bytes = await get(key);
      await t.db.delete(evidenceItems).where(eq(evidenceItems.id, first!.id));
      store.get = get;
      return bytes;
    };
    expect(await rebuildSearchIndex(t.db, store)).toEqual({
      indexed: 1,
      missingBlobs: 0,
    });
    expect(await t.db.select().from(searchDocuments)).toMatchObject([
      { evidenceItemId: next!.id, textFolded: "tai lieu goc" },
    ]);
  });

  it("AUD-TEST-002 đi qua mốc 500 và sửa cả chỉ mục đã có", async () => {
    await seedDocument();
    await t.db.execute(sql`
      insert into evidence_items (workspace_id, blob_id, source, external_id, observed_at)
      select workspace_id, blob_id, source, 'copy-' || n, observed_at
      from evidence_items cross join generate_series(1, 500) as copies(n)
      where workspace_id = ${wsA}
    `);
    await t.db.update(searchDocuments).set({ textFolded: "sai" });
    expect(await rebuildSearchIndex(t.db, store)).toEqual({
      indexed: 501,
      missingBlobs: 0,
    });
    const rows = await t.db.select().from(searchDocuments);
    expect(rows).toHaveLength(501);
    expect(rows.every((r) => r.textFolded === "tai lieu goc")).toBe(true);
  }, 60000);

  it("dựng lại đúng số dòng search_documents đã xoá, từ evidence_items + blob", async () => {
    const evidence = createEvidenceService({ db: t.db, store });
    await evidence.ingest({
      actorId: "admin",
      workspaceId: wsA,
      source: "document",
      externalId: "doc-1",
      content: "Còn hàng không?",
      contentType: "text/plain",
      observedAt: new Date("2026-11-22T08:00:00Z"),
    });
    await evidence.ingest({
      actorId: "admin",
      workspaceId: wsA,
      source: "document",
      externalId: "doc-2",
      content: "Đã giao hàng rồi",
      contentType: "text/plain",
      observedAt: new Date("2026-11-22T09:00:00Z"),
    });
    const before = await t.db.select().from(searchDocuments);
    expect(before).toHaveLength(2);

    // Mô phỏng chỉ mục lệch: xoá sạch search_documents (migration lùi, sự cố).
    await t.db.delete(searchDocuments);
    expect(await t.db.select().from(searchDocuments)).toHaveLength(0);

    const result = await rebuildSearchIndex(t.db, store);
    expect(result).toEqual({ indexed: 2, missingBlobs: 0 });

    const after = await t.db
      .select({ textFolded: searchDocuments.textFolded })
      .from(searchDocuments)
      .where(eq(searchDocuments.workspaceId, wsA));
    expect(after.map((r) => r.textFolded).sort()).toEqual(
      ["con hang khong?", "da giao hang roi"].sort(),
    );
  });

  it("đếm riêng bằng chứng thiếu blob, không chặn phần còn lại", async () => {
    const evidence = createEvidenceService({ db: t.db, store });
    await evidence.ingest({
      actorId: "admin",
      workspaceId: wsA,
      source: "document",
      externalId: "doc-1",
      content: "Nội dung còn blob",
      contentType: "text/plain",
      observedAt: new Date("2026-11-22T08:00:00Z"),
    });
    const { itemId } = await evidence.ingest({
      actorId: "admin",
      workspaceId: wsA,
      source: "document",
      externalId: "doc-2",
      content: "Nội dung sẽ mất blob",
      contentType: "text/plain",
      observedAt: new Date("2026-11-22T09:00:00Z"),
    });
    const lost = await evidence.getContent({
      actorId: "admin",
      workspaceId: wsA,
      itemId,
    });
    await store.delete(lost.item.sha256);

    const result = await rebuildSearchIndex(t.db, store);
    expect(result).toEqual({ indexed: 1, missingBlobs: 1 });
    expect(await t.db.select().from(searchDocuments)).toMatchObject([
      { textFolded: "noi dung con blob" },
    ]);
  });

  it("lũy đẳng: chạy lại trên chỉ mục đã đúng không đổi số dòng", async () => {
    const evidence = createEvidenceService({ db: t.db, store });
    await evidence.ingest({
      actorId: "admin",
      workspaceId: wsA,
      source: "document",
      externalId: "doc-1",
      content: "Một mục duy nhất",
      contentType: "text/plain",
      observedAt: new Date("2026-11-22T08:00:00Z"),
    });
    const r1 = await rebuildSearchIndex(t.db, store);
    const r2 = await rebuildSearchIndex(t.db, store);
    expect(r1).toEqual({ indexed: 1, missingBlobs: 0 });
    expect(r2).toEqual({ indexed: 1, missingBlobs: 0 });
    expect(await t.db.select().from(searchDocuments)).toHaveLength(1);
  });
});

describe("dựng lại chỉ mục khi module tắt", () => {
  it("từ chối trước khi xóa chỉ mục nếu một workspace bị tắt", async () => {
    const evidence = createEvidenceService({ db: t.db, store });
    await evidence.ingestAsSystem({
      workspaceId: wsA,
      source: "document",
      externalId: "a",
      content: "nội dung",
      contentType: "text/plain",
      observedAt: new Date("2026-11-22T08:00:00Z"),
    });
    const before = await t.db.select().from(searchDocuments);
    await t.db.insert(workspaceFeatures).values({
      workspaceId: wsA,
      featureKey: "core.evidence",
      enabled: false,
      updatedBy: "admin",
    });
    await expect(rebuildSearchIndex(t.db, store)).rejects.toThrow(
      "Module không khả dụng",
    );
    expect(await t.db.select().from(searchDocuments)).toEqual(before);
  });
  it("từ chối cấu hình sai cả khi không có workspace", async () => {
    await t.db.delete(workspaces);
    await expect(
      rebuildSearchIndex(t.db, store, "unknown.item"),
    ).rejects.toThrow("invalid_module_availability");
  });
});
