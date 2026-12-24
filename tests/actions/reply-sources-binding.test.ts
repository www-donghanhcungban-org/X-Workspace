import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createActionService } from "@/src/actions/ledger";
import { createReplyContextBuilder } from "@/src/conversations/reply-context";
import { createReplySourceService } from "@/src/conversations/reply-sources";
import {
  actionLedger,
  evidenceItems,
  members,
  workspaceFeatures,
  workspaces,
} from "@/src/db/schema";
import { createMemoryBlobStore } from "@/src/evidence/blob-store";
import { createEvidenceService } from "@/src/evidence/service";

import { type Env, NOW, setup } from "./helpers";

// RM-05 (§4.2): bản duyệt gắn với phiên bản nguồn/chính sách. Nguồn đổi thì `revision` đổi và việc đang chờ gửi bị chặn.
let e: Env;
let store: ReturnType<typeof createMemoryBlobStore>;
let evidence: ReturnType<typeof createEvidenceService>;
let sources: ReturnType<typeof createReplySourceService>;

beforeEach(async () => {
  e = await setup();
  store = createMemoryBlobStore();
  evidence = createEvidenceService({ db: e.t.db, store });
  sources = createReplySourceService({ db: e.t.db, evidence });
});
afterEach(async () => {
  await e.t.client.close();
});

const doc = (title: string, content: string, workspaceId = e.ws) =>
  evidence.ingestAsSystem({
    workspaceId,
    source: "document",
    externalId: title,
    content,
    contentType: "text/plain",
    observedAt: NOW,
  });
const target = (id: string) => ({
  actorId: "admin",
  workspaceId: e.ws,
  target: { type: "evidence" as const, id },
});
const allow = (id: string, kind: "policy" | "reference" = "policy") =>
  sources.allow({ ...target(id), kind });
const withdraw = (id: string) => sources.withdraw(target(id));
const allowedDoc = async (title = "Đổi trả", content = "Đổi trả 7 ngày") => {
  const { itemId } = await doc(title, content);
  await allow(itemId);
  return itemId;
};
const build = () =>
  createReplyContextBuilder({ db: e.t.db, evidence }).build({
    actorId: "member",
    workspaceId: e.ws,
    conversationId: e.conv,
  });
const request = async (revision?: string) =>
  e.actions.requestSend({
    actorId: "member",
    workspaceId: e.ws,
    draftId: await e.draft(),
    expectedDraftVersion: 1,
    expectedContextRevision: revision ?? (await e.rev("member")),
    idempotencyKey: crypto.randomUUID(),
  });
const row = async (id: string) =>
  (await e.t.db.select().from(actionLedger).where(eq(actionLedger.id, id)))[0]!;
const disableEvidence = () =>
  e.t.db.insert(workspaceFeatures).values({
    workspaceId: e.ws,
    featureKey: "core.evidence",
    enabled: false,
    updatedBy: "owner",
  });

describe("ngữ cảnh chỉ có nguồn được phép", () => {
  it("nguồn được phép kèm nội dung; tài liệu nội bộ và của workspace khác không có chữ nào lọt vào", async () => {
    const id = await allowedDoc();
    await doc("Giá vốn", "BÍ-MẬT-GIÁ-VỐN 90.000");
    const [b] = await e.t.db
      .insert(workspaces)
      .values({ name: "B" })
      .returning();
    await e.t.db
      .insert(members)
      .values({ workspaceId: b!.id, userId: "admin", role: "admin" });
    const other = await doc("Đổi trả", "CHÍNH-SÁCH-CỦA-B", b!.id);
    await sources.allow({
      ...target(other.itemId),
      workspaceId: b!.id,
      kind: "policy",
    });

    const c = await build();
    expect(c.sources).toMatchObject([{ id, text: "Đổi trả 7 ngày" }]);
    const all = JSON.stringify(c);
    expect(all).not.toContain("BÍ-MẬT-GIÁ-VỐN");
    expect(all).not.toContain("Giá vốn");
    expect(all).not.toContain("CHÍNH-SÁCH-CỦA-B");
  });

  it("nội dung bị sửa sau lưng (sai băm) hoặc mất: không có chữ, báo cần người", async () => {
    const { itemId, sha256 } = await doc("Đổi trả", "Đổi trả 7 ngày");
    await allow(itemId);
    store.corrupt(sha256, new TextEncoder().encode("Đổi trả 700 ngày"));
    const bad = await build();
    expect(bad.sources).toMatchObject([{ id: itemId, text: null }]);
    expect(bad.needsHuman).toContain("source_unreadable");
    await store.delete(sha256);
    expect((await build()).needsHuman).toContain("source_unreadable");
  });

  it("nguồn được phép đã có bản mới: không dùng bản cũ, báo cần người", async () => {
    await allowedDoc();
    await doc("Đổi trả", "Đổi trả 3 ngày");
    const c = await build();
    expect(c.sources).toEqual([]);
    expect(c.needsHuman).toContain("source_outdated");
  });
});

/** Mỗi thay đổi nguồn phải làm đổi `revision` VÀ chặn việc đã xếp hàng. */
const CHANGES: [string, (id: string) => Promise<unknown>][] = [
  ["thu hồi", withdraw],
  ["đổi loại", (id) => allow(id, "reference")],
  ["nhập bản mới", () => doc("Đổi trả", "Đổi trả 3 ngày")],
  [
    "xoá tài liệu",
    (id) => e.t.db.delete(evidenceItems).where(eq(evidenceItems.id, id)),
  ],
  ["cho phép thêm nguồn", () => allowedDoc("Bảo hành", "Bảo hành 6 tháng")],
  ["tắt module bằng chứng", disableEvidence],
];

describe("revision", () => {
  it("bộ dựng có và không có kho nội dung cho cùng revision (trang và sổ gửi phải khớp)", async () => {
    await allowedDoc();
    expect((await build()).revision).toBe(await e.rev("member"));
  });

  it("tài liệu nội bộ mới không làm đổi revision", async () => {
    const before = await e.rev();
    await doc("Giá vốn", "90.000");
    expect(await e.rev()).toBe(before);
  });

  it.each(CHANGES)(
    "%s → revision đổi, yêu cầu cũ bị từ chối",
    async (_n, f) => {
      const id = await allowedDoc();
      const seen = await e.rev("member");
      await f(id);
      expect(await e.rev("member")).not.toBe(seen);
      await expect(request(seen)).rejects.toMatchObject({
        reason: "context_changed",
      });
      expect(await e.t.db.select().from(actionLedger)).toEqual([]);
    },
  );
});

describe("bản duyệt", () => {
  it("ghi đúng phiên bản nguồn, không ghi nội dung hay tên; nguồn không đổi thì gửi được", async () => {
    const id = await allowedDoc();
    const a = await request();
    const { contextSources } = await row(a.id);
    expect(contextSources).toEqual([
      {
        type: "evidence",
        id,
        kind: "policy",
        hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      },
    ]);
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "sent",
    });
  });

  it("không có nguồn nào: ghi danh sách rỗng, vẫn gửi được", async () => {
    const a = await request();
    expect((await row(a.id)).contextSources).toEqual([]);
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "sent",
    });
  });

  it.each(CHANGES)("%s sau khi duyệt → không gửi", async (_n, f) => {
    const id = await allowedDoc();
    const a = await request();
    await f(id);
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect(await row(a.id)).toMatchObject({ errorCode: "context_changed" });
    expect(e.send).not.toHaveBeenCalled();
  });

  it("thu hồi ngay trước lần đọc cuối → không gửi", async () => {
    const id = await allowedDoc();
    const a = await request();
    const query = e.t.client.query.bind(e.t.client);
    let done = false;
    const worker = createActionService({
      db: e.t.db,
      box: e.box,
      live: () => true,
      now: () => NOW,
      resolveProvider: () => {
        vi.spyOn(e.t.client, "query").mockImplementationOnce(
          async (...args) => {
            await withdraw(id);
            done = true;
            return query(...args);
          },
        );
        return e.state.provider;
      },
    });
    expect(await worker.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect(done).toBe(true);
    expect((await row(a.id)).errorCode).toBe("context_changed");
    expect(e.send).not.toHaveBeenCalled();
  });

  it("dòng sổ cũ chưa ghi phiên bản nguồn phải duyệt lại", async () => {
    const a = await request();
    await e.t.db
      .update(actionLedger)
      .set({ contextSources: null })
      .where(eq(actionLedger.id, a.id));
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect((await row(a.id)).errorCode).toBe("context_changed");
    expect(e.send).not.toHaveBeenCalled();
  });
});
