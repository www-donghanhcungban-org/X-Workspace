import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  actionLedger,
  conversations,
  members,
  socialAccounts,
} from "@/src/db/schema";

import { type Env, setup } from "./helpers";

// RM-02 (một phần; docs/work/2026-12-06-reliable-messaging-agent): kiểm ngay trước khi gọi nhà cung cấp — đích đã đổi
// (AC-RM-08) và quyền của người yêu cầu đã bị thu hồi (AC-RM-07). Cả hai đều chắc-chắn-chưa-gửi: failed, không gọi API.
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

describe("AC-RM-08 — đích đổi sau khi duyệt", () => {
  it("tài khoản bên nhà cung cấp đổi sau xếp hàng → không gửi sang tài khoản khác", async () => {
    const a = await queue();
    await e.t.db
      .update(socialAccounts)
      .set({ externalId: "page-khac" })
      .where(eq(socialAccounts.id, e.account));
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect((await row(a.id)).errorCode).toBe("target_changed");
    expect(e.send).not.toHaveBeenCalled();
  });

  it("id hội thoại bên nhà cung cấp đổi giữa lúc xếp hàng và lúc gửi → failed target_changed, không gọi API", async () => {
    const a = await queue();
    await e.t.db
      .update(conversations)
      .set({ externalId: "conv-OTHER" })
      .where(eq(conversations.id, e.conv));
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect(await row(a.id)).toMatchObject({
      state: "failed",
      errorCode: "target_changed",
    });
    expect(e.send).not.toHaveBeenCalled();
  });

  it("đích không đổi → gửi bình thường", async () => {
    const a = await queue();
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "sent",
    });
    expect(e.send).toHaveBeenCalledTimes(1);
  });
});

describe("AC-RM-07 — quyền bị thu hồi sau khi xếp hàng", () => {
  it("người yêu cầu bị gỡ khỏi workspace → failed permission_revoked, không gọi API", async () => {
    const a = await queue();
    await e.t.db.delete(members).where(eq(members.userId, "member"));
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect(await row(a.id)).toMatchObject({
      state: "failed",
      errorCode: "permission_revoked",
    });
    expect(e.send).not.toHaveBeenCalled();
  });

  it("quyền còn nguyên → gửi bình thường", async () => {
    const a = await queue();
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "sent",
    });
  });
});
