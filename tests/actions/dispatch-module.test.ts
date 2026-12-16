import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  actionLedger,
  providerConnections,
  workspaceFeatures,
  workspaces,
} from "@/src/db/schema";

import { type Env, setup } from "./helpers";

// RM-02 (một phần; docs/work/2026-12-06-reliable-messaging-agent), AC-RM-07/05: module hộp thư bị tắt sau khi xếp hàng,
// và hội thoại/kết nối nhà cung cấp lệch workspace. Cả hai chắc-chắn-chưa-gửi: failed, không gọi API.
let e: Env;
beforeEach(async () => {
  e = await setup();
});
afterEach(async () => {
  await e.t.client.close();
});

const queue = async () => {
  const draftId = await e.draft("Dạ còn ạ");
  return e.actions.requestSend({
    expectedContextRevision: await e.rev(),
    actorId: "member",
    workspaceId: e.ws,
    draftId,
    expectedDraftVersion: 1,
    idempotencyKey: `k-${crypto.randomUUID()}`,
  });
};
const row = async (id: string) =>
  (await e.t.db.select().from(actionLedger).where(eq(actionLedger.id, id)))[0]!;

describe("AC-RM-07 — module core.inbox bị tắt sau khi xếp hàng", () => {
  it("tắt module trong workspace → failed module_disabled, không gọi API", async () => {
    const a = await queue();
    await e.t.db.insert(workspaceFeatures).values({
      workspaceId: e.ws,
      featureKey: "core.inbox",
      enabled: false,
      updatedBy: "admin",
    });
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect(await row(a.id)).toMatchObject({
      state: "failed",
      errorCode: "module_disabled",
    });
    expect(e.send).not.toHaveBeenCalled();
  });

  it("module còn bật (có dòng enabled) → gửi bình thường", async () => {
    const a = await queue();
    await e.t.db.insert(workspaceFeatures).values({
      workspaceId: e.ws,
      featureKey: "core.inbox",
      enabled: true,
      updatedBy: "admin",
    });
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "sent",
    });
  });

  it("không có dòng cấu hình (mặc định bật) → gửi bình thường", async () => {
    const a = await queue();
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "sent",
    });
  });
});

describe("AC-RM-05 — ánh xạ lệch workspace", () => {
  it("kết nối nhà cung cấp thuộc workspace khác → failed target_changed, không gọi API", async () => {
    const a = await queue();
    const [other] = await e.t.db
      .insert(workspaces)
      .values({ name: "B", outboundEnabled: true })
      .returning();
    await e.t.db
      .update(providerConnections)
      .set({ workspaceId: other!.id })
      .where(eq(providerConnections.workspaceId, e.ws));
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect(await row(a.id)).toMatchObject({
      state: "failed",
      errorCode: "target_changed",
    });
    expect(e.send).not.toHaveBeenCalled();
  });
});
