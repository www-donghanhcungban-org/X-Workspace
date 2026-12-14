import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ConflictError } from "@/src/auth/errors";
import { actionLedger, workspaces } from "@/src/db/schema";
import { ValidationError } from "@/src/providers/types";

import { type Env, setup } from "./helpers";

// RM-01 (ADR-0010 đề xuất, docs/work/2026-12-06-reliable-messaging-agent): người duyệt chỉ xếp hàng đúng bản đã xem, khoá lũy
// đẳng gắn với toàn bộ yêu cầu, hạn mức giờ được nhận nguyên tử.
let e: Env;
beforeEach(async () => {
  e = await setup();
});
afterEach(async () => {
  await e.t.client.close();
});

const req = async (
  draftId: string,
  over: Partial<Parameters<Env["actions"]["requestSend"]>[0]> = {},
) =>
  e.actions.requestSend({
    expectedContextRevision: await e.rev("member"),
    actorId: "member",
    workspaceId: e.ws,
    draftId,
    expectedDraftVersion: 1,
    idempotencyKey: "k1",
    ...over,
  });
const rows = () => e.t.db.select().from(actionLedger);
const edit = (draftId: string, baseVersion: number, text: string) =>
  e.drafts.edit({
    actorId: "member",
    workspaceId: e.ws,
    draftId,
    baseVersion,
    text,
  });

describe("AC-RM-01 — gửi đúng phiên bản đã xem", () => {
  it("A xem v1, B sửa v2, A bấm gửi: xung đột, không có dòng sổ và không gọi nhà cung cấp", async () => {
    const d = await e.draft("Bản một");
    await edit(d, 1, "Bản hai");
    const err = await req(d, { expectedDraftVersion: 1 }).catch((x) => x);
    expect(err).toBeInstanceOf(ConflictError);
    expect((err as ConflictError).reason).toBe("draft_version_mismatch");
    expect(await rows()).toHaveLength(0);
    expect(e.send).not.toHaveBeenCalled();
  });

  it("xem lại v2 rồi gửi: xếp hàng đúng v2 và nội dung băm của v2", async () => {
    const d = await e.draft("Bản một");
    await edit(d, 1, "Bản hai");
    const a = await req(d, { expectedDraftVersion: 2 });
    expect(a).toMatchObject({ state: "queued", draftVersion: 2 });
  });

  it("phiên bản xem là phiên bản tương lai cũng bị từ chối", async () => {
    const d = await e.draft();
    await expect(req(d, { expectedDraftVersion: 2 })).rejects.toMatchObject({
      reason: "draft_version_mismatch",
    });
    expect(await rows()).toHaveLength(0);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "phiên bản xem không hợp lệ (%s) là lỗi đầu vào, không đoán bản hiện hành",
    async (v) => {
      const d = await e.draft();
      await expect(req(d, { expectedDraftVersion: v })).rejects.toBeInstanceOf(
        ValidationError,
      );
      expect(await rows()).toHaveLength(0);
    },
  );

  it("ghi dấu vân tay yêu cầu dạng sha256", async () => {
    const d = await e.draft();
    await req(d);
    const [row] = await rows();
    expect(row!.requestFingerprint).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("AC-RM-10 — khoá lũy đẳng gắn với toàn bộ yêu cầu", () => {
  it("phát lại đúng yêu cầu: cùng hành động, không tạo thêm", async () => {
    const d = await e.draft();
    const a = await req(d);
    const b = await req(d);
    expect(b).toMatchObject({ id: a.id, created: false });
    expect(await rows()).toHaveLength(1);
  });

  it("cùng khoá, nháp khác: xung đột", async () => {
    const d1 = await e.draft("Một");
    const d2 = await e.draft("Hai");
    await req(d1);
    await expect(req(d2)).rejects.toMatchObject({
      reason: "idempotency_conflict",
    });
  });

  it("cùng khoá, cùng nháp nhưng đã sang phiên bản khác: xung đột, không trả hành động của bản cũ", async () => {
    const d = await e.draft("Một");
    await req(d);
    // Hành động đầu bị huỷ để nháp còn mở và sửa được; yêu cầu mới dưới khoá cũ nay mang nội dung khác.
    await e.t.db
      .update(actionLedger)
      .set({ state: "cancelled", finishedAt: new Date() });
    await edit(d, 1, "Hai");
    await expect(req(d, { expectedDraftVersion: 2 })).rejects.toMatchObject({
      reason: "idempotency_conflict",
    });
  });

  it("nhánh thua cuộc đua: hai nháp cùng khoá song song, đúng một nháp thắng và nháp kia xung đột", async () => {
    const d1 = await e.draft("Một");
    const d2 = await e.draft("Hai");
    const settled = await Promise.allSettled([req(d1), req(d2)]);
    expect(settled.filter((s) => s.status === "fulfilled")).toHaveLength(1);
    const lost = settled.find((s) => s.status === "rejected") as
      PromiseRejectedResult | undefined;
    expect(lost?.reason).toBeInstanceOf(ConflictError);
    expect((lost!.reason as ConflictError).reason).toBe("idempotency_conflict");
    expect(await rows()).toHaveLength(1);
  });

  it("dòng sổ cũ chưa có dấu vân tay vẫn phát lại theo nháp như trước", async () => {
    const d = await e.draft();
    const a = await req(d);
    await e.t.db
      .update(actionLedger)
      .set({ requestFingerprint: null })
      .where(eq(actionLedger.id, a.id));
    expect(await req(d)).toMatchObject({ id: a.id, created: false });
  });
});

describe("AC-RM-11 — hạn mức giờ còn một suất", () => {
  it("hai yêu cầu song song: đúng một xếp hàng, yêu cầu kia bị chặn rate_limited", async () => {
    await e.t.db
      .update(workspaces)
      .set({ outboundMaxPerHour: 1 })
      .where(eq(workspaces.id, e.ws));
    const d1 = await e.draft("Một");
    const d2 = await e.draft("Hai");
    const [a, b] = await Promise.all([
      req(d1, { idempotencyKey: "ka" }),
      req(d2, { idempotencyKey: "kb" }),
    ]);
    const states = [a.state, b.state].sort();
    expect(states).toEqual(["blocked", "queued"]);
    const blocked = [a, b].find((x) => x.state === "blocked")!;
    expect(blocked.blockedReason).toBe("rate_limited");
  });
});
