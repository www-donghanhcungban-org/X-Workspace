import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ConflictError } from "@/src/auth/errors";
import { createReplyContextBuilder } from "@/src/conversations/reply-context";
import { actionLedger, conversations, messages } from "@/src/db/schema";
import { ValidationError } from "@/src/providers/types";

import { type Env, H, NOW, setup } from "./helpers";

// RM-05/RM-02: người duyệt chỉ gửi được khi ngữ cảnh hội thoại vẫn đúng như lúc họ xem (`revision`). Khách nhắn thêm hay tin
// bị đổi giữa lúc mở trang và lúc bấm gửi → xung đột `context_changed`, không xếp hàng bản trả lời cho tình huống cũ.
let e: Env;
beforeEach(async () => {
  e = await setup();
});
afterEach(async () => {
  await e.t.client.close();
});

const seenRevision = async () =>
  (
    await createReplyContextBuilder({ db: e.t.db }).build({
      actorId: "member",
      workspaceId: e.ws,
      conversationId: e.conv,
    })
  ).revision;
const req = async (
  draftId: string,
  over: Partial<Parameters<Env["actions"]["requestSend"]>[0]> = {},
) =>
  e.actions.requestSend({
    expectedContextRevision: await seenRevision(),
    actorId: "member",
    workspaceId: e.ws,
    draftId,
    expectedDraftVersion: 1,
    idempotencyKey: "k1",
    ...over,
  });
const rows = () => e.t.db.select().from(actionLedger);

describe("expectedContextRevision", () => {
  it("ngữ cảnh không đổi: xếp hàng bình thường", async () => {
    const d = await e.draft();
    const a = await req(d, { expectedContextRevision: await seenRevision() });
    expect(a).toMatchObject({ state: "queued", created: true });
  });

  it("khách nhắn thêm sau khi người duyệt xem: context_changed, không có dòng sổ, không gọi nhà cung cấp", async () => {
    const d = await e.draft();
    const seen = await seenRevision();
    await e.addMessage({
      text: "À mà cho mình hỏi thêm",
      sentAt: new Date(NOW.getTime() - H / 2),
    });
    const err = await req(d, { expectedContextRevision: seen }).catch((x) => x);
    expect(err).toBeInstanceOf(ConflictError);
    expect((err as ConflictError).reason).toBe("context_changed");
    expect(await rows()).toHaveLength(0);
    expect(e.send).not.toHaveBeenCalled();
  });

  it("tin đã có bị đổi chữ sau khi xem cũng là context_changed", async () => {
    const d = await e.draft();
    const seen = await seenRevision();
    await e.t.db
      .update(messages)
      .set({ text: "Nội dung đã khác" })
      .where(eq(messages.conversationId, e.conv));
    await expect(
      req(d, { expectedContextRevision: seen }),
    ).rejects.toMatchObject({ reason: "context_changed" });
    expect(await rows()).toHaveLength(0);
  });

  it("tin cũ đồng bộ muộn ngoài 100 tin hiển thị vẫn làm bản duyệt hết hiệu lực", async () => {
    const d = await e.draft();
    await e.t.db.insert(messages).values(
      Array.from({ length: 100 }, (_, i) => ({
        workspaceId: e.ws,
        conversationId: e.conv,
        socialAccountId: e.account,
        externalId: `recent-${i}`,
        direction: "incoming" as const,
        author: "Lan",
        text: `Tin gần đây ${i}`,
        sentAt: new Date(NOW.getTime() - H / 4 + i),
      })),
    );
    const seen = await seenRevision();
    await e.addMessage({
      text: "Tin cũ vừa được đồng bộ",
      sentAt: new Date(NOW.getTime() - 2 * H),
    });
    await expect(
      req(d, { expectedContextRevision: seen }),
    ).rejects.toMatchObject({
      reason: "context_changed",
    });
    expect(await rows()).toHaveLength(0);
    expect(e.send).not.toHaveBeenCalled();
  });

  it("đích hội thoại thay đổi sau khi xem → từ chối bản duyệt cũ [F-003/AC-11]", async () => {
    const d = await e.draft();
    const seen = await seenRevision();
    await e.t.db
      .update(conversations)
      .set({ externalId: "dich-khac" })
      .where(eq(conversations.id, e.conv));
    await expect(
      req(d, { expectedContextRevision: seen }),
    ).rejects.toMatchObject({ reason: "context_changed" });
    expect(await rows()).toHaveLength(0);
    expect(e.send).not.toHaveBeenCalled();
  });

  it("trạng thái lịch sử thay đổi sau khi xem → từ chối bản duyệt cũ", async () => {
    const d = await e.draft();
    const seen = await seenRevision();
    await e.t.db
      .update(conversations)
      .set({ backfillCursor: "cursor-chua-lay" })
      .where(eq(conversations.id, e.conv));
    await expect(
      req(d, { expectedContextRevision: seen }),
    ).rejects.toMatchObject({ reason: "context_changed" });
    expect(await rows()).toHaveLength(0);
    expect(e.send).not.toHaveBeenCalled();
  });

  it("xem lại bản mới rồi gửi thì được", async () => {
    const d = await e.draft();
    await e.addMessage({ sentAt: new Date(NOW.getTime() - H / 2) });
    const a = await req(d, { expectedContextRevision: await seenRevision() });
    expect(a.state).toBe("queued");
  });

  it("bỏ trống là lỗi đầu vào: không còn đường gửi bỏ qua bước kiểm ngữ cảnh (D-142)", async () => {
    const d = await e.draft();
    await expect(
      req(d, { expectedContextRevision: undefined as unknown as string }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await rows()).toHaveLength(0);
    expect(e.send).not.toHaveBeenCalled();
  });

  it.each(["", "abc", "G".repeat(64), "a".repeat(63), "A".repeat(64)])(
    "mã phiên bản ngữ cảnh sai định dạng (%j) là lỗi đầu vào",
    async (bad) => {
      const d = await e.draft();
      await expect(
        req(d, { expectedContextRevision: bad }),
      ).rejects.toBeInstanceOf(ValidationError);
      expect(await rows()).toHaveLength(0);
    },
  );

  it("phát lại cùng khoá sau khi hội thoại đổi vẫn trả hành động cũ, không báo xung đột", async () => {
    const d = await e.draft();
    const seen = await seenRevision();
    const first = await req(d, { expectedContextRevision: seen });
    await e.addMessage({ sentAt: new Date(NOW.getTime() - H / 2) });
    const again = await req(d, { expectedContextRevision: seen });
    expect(again).toMatchObject({ id: first.id, created: false });
    expect(await rows()).toHaveLength(1);
  });
});
