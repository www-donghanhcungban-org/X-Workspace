import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { actionLedger, messages } from "@/src/db/schema";

import { type Env, NOW, setup } from "./helpers";

// RM-02 (một phần), AC-RM-03: khách nhắn thêm sau khi người duyệt bấm gửi (được hệ thống quan sát trước lúc gửi) → nháp cũ,
// không gửi, nêu nguyên nhân. Mốc so sánh là `messages.created_at` (đồng hồ CSDL) ghi lúc xếp hàng.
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

const addMessage = async (direction: "incoming" | "outgoing") => {
  const [conv] = await e.t.db.query.conversations.findMany({
    where: (c, { eq: same }) => same(c.id, e.conv),
  });
  await e.t.db.insert(messages).values({
    workspaceId: e.ws,
    conversationId: e.conv,
    socialAccountId: conv!.socialAccountId,
    externalId: `late-${crypto.randomUUID()}`,
    direction,
    author: direction === "incoming" ? "Lan" : "Nhân viên",
    text: "Tin đến muộn",
    sentAt: new Date(NOW.getTime() - 60_000),
  });
};

describe("AC-RM-03 — tin khách đến sau khi xếp hàng", () => {
  it("lúc xếp hàng ghi mốc tin đến đã quan sát", async () => {
    const a = await queue();
    expect((await row(a.id)).contextIncomingWatermark).toBeInstanceOf(Date);
  });

  it("có tin khách đến mới được quan sát trước lúc gửi → failed context_changed, không gọi API (kể cả khi giờ nền tảng cũ)", async () => {
    const a = await queue();
    await addMessage("incoming");
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect(await row(a.id)).toMatchObject({
      state: "failed",
      errorCode: "context_changed",
    });
    expect(e.send).not.toHaveBeenCalled();
  });

  it("không có tin đến mới → gửi bình thường", async () => {
    const a = await queue();
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "sent",
    });
  });

  it("tin ĐI mới (echo, nhân viên) không làm nháp cũ ở lát này — chỉ tin khách đến", async () => {
    const a = await queue();
    await addMessage("outgoing");
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "sent",
    });
  });

  it("dòng sổ cũ không có mốc (trước migration 0031) → không kiểm, gửi bình thường", async () => {
    const a = await queue();
    await e.t.db
      .update(actionLedger)
      .set({ contextIncomingWatermark: null })
      .where(eq(actionLedger.id, a.id));
    await addMessage("incoming");
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "sent",
    });
  });
});
