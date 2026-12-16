import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createActionService } from "@/src/actions/ledger";
import {
  actionLedger,
  conversations,
  messages,
  socialAccounts,
  sourceCheckpoints,
} from "@/src/db/schema";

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

  it.each(["incoming", "target", "coverage"] as const)(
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
              else if (change === "coverage")
                await e.t.db
                  .update(conversations)
                  .set({ backfillCursor: "gap-cuoi" })
                  .where(eq(conversations.id, e.conv));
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
        change === "target" ? "target_changed" : "context_changed",
      );
    },
  );

  it("không có tin đến mới → gửi bình thường", async () => {
    const a = await queue();
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "sent",
    });
  });

  it("coverage đổi sau khi duyệt nhưng trước khi gửi: phải chặn gửi [F-003/AC-13]", async () => {
    const a = await queue();
    await e.t.db
      .update(conversations)
      .set({ backfillCursor: "con-chua-dong-bo" })
      .where(eq(conversations.id, e.conv));
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect((await row(a.id)).errorCode).toBe("context_changed");
    expect(e.send).not.toHaveBeenCalled();
  });

  it.each(["participant", "account"] as const)(
    "đổi tên hiển thị %s sau khi duyệt buộc xem lại",
    async (name) => {
      const a = await queue();
      if (name === "participant")
        await e.t.db
          .update(conversations)
          .set({ participantName: "Mai" })
          .where(eq(conversations.id, e.conv));
      else
        await e.t.db
          .update(socialAccounts)
          .set({ displayName: "Trang khác" })
          .where(eq(socialAccounts.id, e.account));
      expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
        status: "failed",
      });
      expect((await row(a.id)).errorCode).toBe("context_changed");
      expect(e.send).not.toHaveBeenCalled();
    },
  );

  it("vượt trần 100 tin đổi phạm vi hiển thị, sau khi xem lại vẫn gửi được", async () => {
    // Chỉ thêm tin đi để phiên bản tin đến không đổi.
    await e.t.db.insert(messages).values(
      Array.from({ length: 99 }, (_, index) => ({
        workspaceId: e.ws,
        conversationId: e.conv,
        socialAccountId: e.account,
        externalId: `old-${index}`,
        direction: "outgoing" as const,
        author: "Trang",
        text: "Tin cũ",
        sentAt: new Date(NOW.getTime() - 7200000 - index),
      })),
    );
    const a = await queue();
    await addMessage("outgoing");
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect((await row(a.id)).errorCode).toBe("context_changed");
    expect(e.send).not.toHaveBeenCalled();
    const reviewed = await queue();
    expect(await e.actions.dispatch({ actionId: reviewed.id })).toEqual({
      status: "sent",
    });
    expect(e.send).toHaveBeenCalledTimes(1);
  });

  it("coverage đổi giữa lúc dựng ngữ cảnh và ghi sổ: không gửi", async () => {
    const draftId = await e.draft("Dạ còn ạ");
    const seen = await e.rev();
    const transaction = e.t.db.transaction.bind(e.t.db);
    vi.spyOn(e.t.db, "transaction").mockImplementationOnce(
      async (fn, config) => {
        await e.t.db
          .update(conversations)
          .set({ backfillCursor: "gap-giua-luc-duyet" })
          .where(eq(conversations.id, e.conv));
        return transaction(fn, config);
      },
    );
    const action = await e.actions.requestSend({
      expectedContextRevision: seen,
      actorId: "member",
      workspaceId: e.ws,
      draftId,
      expectedDraftVersion: 1,
      idempotencyKey: "coverage-late",
    });
    expect(await e.actions.dispatch({ actionId: action.id })).toEqual({
      status: "failed",
    });
    expect((await row(action.id)).errorCode).toBe("context_changed");
    expect(e.send).not.toHaveBeenCalled();
  });

  it("action cũ thiếu dấu coverage: phải duyệt lại và không gửi", async () => {
    const a = await queue();
    await e.t.db
      .update(actionLedger)
      .set({ contextCoverageFingerprint: null })
      .where(eq(actionLedger.id, a.id));
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect((await row(a.id)).errorCode).toBe("context_changed");
    expect(e.send).not.toHaveBeenCalled();
  });

  it("đồng bộ báo lỗi sau duyệt: không gửi với coverage cũ", async () => {
    const a = await queue();
    await e.t.db.insert(sourceCheckpoints).values({
      workspaceId: e.ws,
      socialAccountId: e.account,
      lastRunAt: NOW,
      consecutiveFailures: 1,
    });
    expect(await e.actions.dispatch({ actionId: a.id })).toEqual({
      status: "failed",
    });
    expect((await row(a.id)).errorCode).toBe("context_changed");
    expect(e.send).not.toHaveBeenCalled();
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
