import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createActionService } from "@/src/actions/ledger";
import { actionLedger, conversations, messages } from "@/src/db/schema";

import { type Env, NOW, setup } from "./helpers";

// RM-02 (một phần), AC-RM-03: khách nhắn thêm sau khi người duyệt bấm gửi (được hệ thống quan sát trước lúc gửi) → nháp cũ,
// không gửi, nêu nguyên nhân. So phiên bản tin đến trên hội thoại, giữ timestamp cho đường lùi.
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
  it("tin đến sau khi kiểm ngữ cảnh nhưng trước khi ghi sổ không được bỏ sót", async () => {
    const draftId = await e.draft("Dạ còn ạ");
    const seen = await e.rev();
    const transaction = e.t.db.transaction.bind(e.t.db);
    vi.spyOn(e.t.db, "transaction").mockImplementationOnce(
      async (fn, config) => {
        await addMessage("incoming");
        return transaction(fn, config);
      },
    );
    const action = await e.actions.requestSend({
      expectedContextRevision: seen,
      actorId: "member",
      workspaceId: e.ws,
      draftId,
      expectedDraftVersion: 1,
      idempotencyKey: "race-context",
    });

    expect(await e.actions.dispatch({ actionId: action.id })).toEqual({
      status: "failed",
    });
    expect((await row(action.id)).errorCode).toBe("context_changed");
    expect(e.send).not.toHaveBeenCalled();
  });

  it("không có tin đến lúc đọc mốc: tin đến trước khi ghi sổ vẫn chặn gửi", async () => {
    await e.t.db.delete(messages).where(eq(messages.conversationId, e.conv));
    const draftId = await e.draft("Dạ còn ạ");
    const seen = await e.rev();
    const transaction = e.t.db.transaction.bind(e.t.db);
    vi.spyOn(e.t.db, "transaction").mockImplementationOnce(
      async (fn, config) => {
        await addMessage("incoming");
        return transaction(fn, config);
      },
    );
    const action = await e.actions.requestSend({
      expectedContextRevision: seen,
      actorId: "member",
      workspaceId: e.ws,
      draftId,
      expectedDraftVersion: 1,
      idempotencyKey: "race-empty-context",
    });
    expect(await e.actions.dispatch({ actionId: action.id })).toEqual({
      status: "failed",
    });
    expect((await row(action.id)).errorCode).toBe("context_changed");
    expect(e.send).not.toHaveBeenCalled();
  });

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

  it.each(["incoming", "target"] as const)(
    "thay đổi %s trước lần đọc cuối cùng khi dispatch → không gọi nhà cung cấp [F-003/AC-12]",
    async (change) => {
      const a = await queue();
      const query = e.t.client.query.bind(e.t.client);
      let committed = false;
      const actions = createActionService({
        db: e.t.db,
        box: e.box,
        live: () => true,
        now: () => NOW,
        resolveProvider: () => {
          // Cho thay đổi commit sau khi đã chọn provider nhưng ngay trước lần đọc cuối của worker.
          vi.spyOn(e.t.client, "query").mockImplementationOnce(
            async (...args) => {
              if (change === "incoming") await e.addMessage();
              else
                await e.t.db
                  .update(conversations)
                  .set({ participantId: "khach-khac" })
                  .where(eq(conversations.id, e.conv));
              committed = true;
              return query(...args);
            },
          );
          return e.state.provider;
        },
      });
      const result = await actions.dispatch({ actionId: a.id });
      expect(committed).toBe(true);
      expect(e.send).not.toHaveBeenCalled();
      expect(result).toEqual({ status: "failed" });
      expect((await row(a.id)).errorCode).toBe(
        change === "incoming" ? "context_changed" : "target_changed",
      );
    },
  );

  it("không có tin đến mới → gửi bình thường", async () => {
    const a = await queue();
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "sent",
    });
  });

  it("sửa nội dung tin đến sau khi duyệt → chặn gửi", async () => {
    const a = await queue();
    await e.t.db
      .update(messages)
      .set({ text: "Nội dung đã thay đổi" })
      .where(eq(messages.conversationId, e.conv));
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect((await row(a.id)).errorCode).toBe("context_changed");
    expect(e.send).not.toHaveBeenCalled();
  });

  it("xoá tin đến sau khi duyệt → chặn gửi", async () => {
    const a = await queue();
    await e.t.db.delete(messages).where(eq(messages.conversationId, e.conv));
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect((await row(a.id)).errorCode).toBe("context_changed");
    expect(e.send).not.toHaveBeenCalled();
  });

  it("tin ĐI mới (echo, nhân viên) không làm nháp cũ ở lát này — chỉ tin khách đến", async () => {
    const a = await queue();
    await addMessage("outgoing");
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "sent",
    });
  });

  it.each([
    ["phiên bản tin đến", { contextIncomingRevision: null }, "context_changed"],
    ["dấu đích", { contextTargetFingerprint: null }, "target_changed"],
  ] as const)(
    "dòng sổ cũ thiếu %s vẫn bị chặn dù lịch sử và mốc thời gian còn nguyên [F-003/AC-12]",
    async (_field, missing, error) => {
      const a = await queue();
      await e.t.db
        .update(actionLedger)
        .set(missing)
        .where(eq(actionLedger.id, a.id));
      expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
        status: "failed",
      });
      expect((await row(a.id)).errorCode).toBe(error);
      expect(e.send).not.toHaveBeenCalled();
    },
  );
  it("dòng sổ cũ không có phiên bản → buộc người duyệt xem lại, không gửi", async () => {
    const a = await queue();
    await e.t.db
      .update(actionLedger)
      .set({ contextIncomingWatermark: null, contextIncomingRevision: null })
      .where(eq(actionLedger.id, a.id));
    await addMessage("incoming");
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect((await row(a.id)).errorCode).toBe("context_changed");
    expect(e.send).not.toHaveBeenCalled();
  });
});
