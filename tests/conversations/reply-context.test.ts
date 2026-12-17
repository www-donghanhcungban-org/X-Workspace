import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ForbiddenError, NotFoundError } from "@/src/auth/errors";
import {
  NEEDS_HUMAN,
  NEEDS_HUMAN_LABEL,
  createReplyContextBuilder,
} from "@/src/conversations/reply-context";
import {
  conversations,
  members,
  messages,
  providerConnections,
  socialAccounts,
  sourceCheckpoints,
  workspaceFeatures,
  workspaces,
} from "@/src/db/schema";
import { FeatureDisabledError } from "@/src/modules/require-feature";

import { type Env, H, NOW, setup } from "../actions/helpers";
import { seedTestUsers } from "../db/helpers";

// RM-05 (docs/work/2026-12-06-reliable-messaging-agent §3.3/§3.4): ngữ cảnh phản hồi do server dựng từ CSDL, chỉ gồm
// hội thoại đích, kèm cờ "cần người" khi thiếu/không chắc. Chưa có mô hình nào trong đường này.
let e: Env;
let b: ReturnType<typeof createReplyContextBuilder>;
beforeEach(async () => {
  e = await setup();
  await seedTestUsers(e.t.db, ["other"]);
  b = createReplyContextBuilder({ db: e.t.db });
});
afterEach(async () => {
  await e.t.client.close();
});

const at = (h: number) => new Date(NOW.getTime() - h * H);
const M = () => ({ actorId: "member", workspaceId: e.ws });
const build = (over: { limit?: number } = {}) =>
  b.build({ ...M(), conversationId: e.conv, ...over });
const add = (over: Partial<typeof messages.$inferInsert>) => e.addMessage(over);
/** Đưa hội thoại về trạng thái đã đồng bộ đủ để các ca khác không dính `history_incomplete`. */
const markSynced = async () => {
  await e.t.db
    .update(conversations)
    .set({ lastMessageAt: NOW, syncedThrough: NOW })
    .where(eq(conversations.id, e.conv));
};

describe("nội dung ngữ cảnh", () => {
  it("lịch sử xếp cũ → mới; replyTo là chuỗi tin khách liên tiếp ở cuối; latestOutbound đúng", async () => {
    await add({ text: "Chào shop", sentAt: at(5) });
    await add({
      direction: "outgoing",
      author: "Shop",
      text: "Dạ chào",
      sentAt: at(4),
    });
    await add({ text: "Còn size M?", sentAt: at(3) });
    await add({ text: "Và màu đỏ?", sentAt: at(2) });
    await markSynced();
    const c = await build();
    // Tin mặc định của helper ("Còn hàng không?") nằm ở 1 giờ trước, tức mới nhất.
    expect(c.history.map((m) => m.text)).toEqual([
      "Chào shop",
      "Dạ chào",
      "Còn size M?",
      "Và màu đỏ?",
      "Còn hàng không?",
    ]);
    expect(c.replyTo).toHaveLength(3);
    const last = c.history.at(-1)!;
    expect(c.replyTo.at(-1)).toBe(last.id);
    expect(c.history.find((m) => m.id === c.latestOutboundId)?.text).toBe(
      "Dạ chào",
    );
    expect(c.target).toMatchObject({
      workspaceId: e.ws,
      socialAccountId: e.account,
      conversationId: e.conv,
      platform: "facebook",
      participantId: "psid",
    });
  });
});

describe("audience: chỉ tin của hội thoại đích", () => {
  it("hội thoại B cùng workspace, cùng tên khách: ngữ cảnh của A không chứa chữ nào của B và ngược lại", async () => {
    const [other] = await e.t.db
      .insert(conversations)
      .values({
        workspaceId: e.ws,
        socialAccountId: e.account,
        externalId: "conv-B",
        participantId: "psid-B",
        participantName: "Lan", // trùng tên hiển thị với A
      })
      .returning();
    await e.t.db.insert(messages).values({
      workspaceId: e.ws,
      conversationId: other!.id,
      socialAccountId: e.account,
      externalId: "mB",
      direction: "incoming",
      author: "Lan",
      text: "BÍ-MẬT-CỦA-B: số thẻ 4111",
      sentAt: at(2),
    });
    await add({ text: "RIÊNG-CỦA-A", sentAt: at(3) });

    const a = await build();
    const bCtx = await b.build({ ...M(), conversationId: other!.id });
    expect(JSON.stringify(a)).not.toContain("BÍ-MẬT-CỦA-B");
    expect(JSON.stringify(bCtx)).not.toContain("RIÊNG-CỦA-A");
    expect(JSON.stringify(bCtx)).not.toContain("Còn hàng không?");
    expect(bCtx.history.map((m) => m.text)).toEqual([
      "BÍ-MẬT-CỦA-B: số thẻ 4111",
    ]);
    expect(bCtx.target.participantId).toBe("psid-B");
  });

  it("tin lạc có conversationId đúng nhưng socialAccountId khác không lọt vào ngữ cảnh", async () => {
    const [c2] = await e.t.db
      .insert(providerConnections)
      .values({
        workspaceId: e.ws,
        provider: "fake",
        label: "c2",
        credentialsEnc: "v1:x",
      })
      .returning();
    const [a2] = await e.t.db
      .insert(socialAccounts)
      .values({
        connectionId: c2!.id,
        platform: "facebook",
        externalId: "page-2",
        displayName: "Trang 2",
      })
      .returning();
    await e.t.db.insert(messages).values({
      workspaceId: e.ws,
      conversationId: e.conv,
      socialAccountId: a2!.id,
      externalId: "stray",
      direction: "incoming",
      author: "Lan",
      text: "TIN-LẠC-TÀI-KHOẢN-KHÁC",
      sentAt: at(0.5),
    });
    const c = await build();
    expect(JSON.stringify(c)).not.toContain("TIN-LẠC");
  });
});

describe("cờ cần người", () => {
  it("đủ điều kiện: tin khách chờ trả lời, đồng bộ tới tin mới nhất, không lỗi → không có lý do", async () => {
    await markSynced();
    expect((await build()).needsHuman).toEqual([]);
  });

  it("hội thoại chưa có tin, hoặc tin cuối là của mình → no_pending_incoming", async () => {
    const [empty] = await e.t.db
      .insert(conversations)
      .values({
        workspaceId: e.ws,
        socialAccountId: e.account,
        externalId: "rong",
        participantId: "p2",
        participantName: "Nam",
      })
      .returning();
    expect(
      (await b.build({ ...M(), conversationId: empty!.id })).needsHuman,
    ).toContain("no_pending_incoming");
    await add({
      direction: "outgoing",
      author: "Shop",
      text: "Dạ còn",
      sentAt: at(0.5),
    });
    await markSynced();
    const c = await build();
    expect(c.replyTo).toEqual([]);
    expect(c.needsHuman).toEqual(["no_pending_incoming"]);
  });

  it("tin khách chờ trả lời có tệp đính kèm → unread_attachment (AC-RM-19)", async () => {
    await add({ text: "", attachmentType: "image", sentAt: at(0.5) });
    await markSynced();
    expect((await build()).needsHuman).toEqual(["unread_attachment"]);
  });

  it("tệp ở tin đã được trả lời rồi thì không đòi người", async () => {
    await add({ text: "", attachmentType: "image", sentAt: at(3) });
    await add({
      direction: "outgoing",
      author: "Shop",
      text: "Dạ đã nhận",
      sentAt: at(2),
    });
    await add({ text: "Cảm ơn", sentAt: at(0.5) });
    await markSynced();
    expect((await build()).needsHuman).toEqual([]);
  });

  it("history_incomplete khi còn lịch sử cũ chưa lấy (backfill dở)", async () => {
    await markSynced();
    await e.t.db
      .update(conversations)
      .set({ backfillCursor: "cur" })
      .where(eq(conversations.id, e.conv));
    const c = await build();
    expect(c.needsHuman).toEqual(["history_incomplete"]);
    expect(c.coverage.olderHistoryMissing).toBe(true);
  });

  it("history_incomplete khi chưa đồng bộ tới tin mới nhất, hoặc chưa từng đồng bộ", async () => {
    await markSynced();
    await e.t.db
      .update(conversations)
      .set({ syncedThrough: at(9) })
      .where(eq(conversations.id, e.conv));
    expect((await build()).needsHuman).toEqual(["history_incomplete"]);
    await e.t.db
      .update(conversations)
      .set({ syncedThrough: null })
      .where(eq(conversations.id, e.conv));
    expect((await build()).needsHuman).toEqual(["history_incomplete"]);
  });

  it("history_incomplete khi lịch sử bị cắt theo trần; vừa đủ trần thì không cắt", async () => {
    await add({ text: "thêm", sentAt: at(0.8) });
    await markSynced();
    // helper đã có 1 tin + 1 tin vừa thêm = 2 tin
    const exact = await build({ limit: 2 });
    expect(exact.coverage.truncated).toBe(false);
    expect(exact.needsHuman).toEqual([]);
    const cut = await build({ limit: 1 });
    expect(cut.coverage.truncated).toBe(true);
    expect(cut.history).toHaveLength(1);
    expect(cut.needsHuman).toEqual(["history_incomplete"]);
  });

  it("đồng bộ tài khoản lỗi liên tiếp → sync_failing; hết lỗi thì hết cờ", async () => {
    await markSynced();
    await e.t.db.insert(sourceCheckpoints).values({
      workspaceId: e.ws,
      socialAccountId: e.account,
      lastRunAt: at(0.1),
      consecutiveFailures: 2,
      lastErrorCode: "http.500",
    });
    expect((await build()).needsHuman).toEqual(["sync_failing"]);
    await e.t.db.update(sourceCheckpoints).set({ consecutiveFailures: 0 });
    expect((await build()).needsHuman).toEqual([]);
  });
});

describe("nhãn hiển thị cho người duyệt", () => {
  it("mỗi lý do cần người có đúng một nhãn không rỗng, không thừa nhãn", () => {
    expect(Object.keys(NEEDS_HUMAN_LABEL).sort()).toEqual(
      [...NEEDS_HUMAN].sort(),
    );
    for (const reason of NEEDS_HUMAN)
      expect(NEEDS_HUMAN_LABEL[reason].trim()).not.toBe("");
  });
});

describe("revision", () => {
  it("ổn định khi không đổi; đổi khi có tin mới, đổi chữ hoặc đổi tệp", async () => {
    await markSynced();
    const r0 = (await build()).revision;
    expect((await build()).revision).toBe(r0);
    await add({ text: "Tin mới", sentAt: at(0.5) });
    const r1 = (await build()).revision;
    expect(r1).not.toBe(r0);
    await e.t.db
      .update(messages)
      .set({ text: "Tin mới (đã sửa)" })
      .where(eq(messages.text, "Tin mới"));
    const r2 = (await build()).revision;
    expect(r2).not.toBe(r1);
    await e.t.db
      .update(messages)
      .set({ attachmentType: "image" })
      .where(eq(messages.text, "Tin mới (đã sửa)"));
    expect((await build()).revision).not.toBe(r2);
  });
});

describe("quyền và phạm vi", () => {
  it("id sai định dạng/lạ hoặc thuộc workspace khác là NotFound; người ngoài bị cấm", async () => {
    for (const id of ["lạ", "00000000-0000-4000-8000-000000000000"])
      await expect(
        b.build({ ...M(), conversationId: id }),
      ).rejects.toBeInstanceOf(NotFoundError);
    const [w2] = await e.t.db
      .insert(workspaces)
      .values({ name: "B" })
      .returning();
    await e.t.db
      .insert(members)
      .values({ workspaceId: w2!.id, userId: "other", role: "owner" });
    await expect(
      b.build({
        actorId: "other",
        workspaceId: w2!.id,
        conversationId: e.conv,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      b.build({ actorId: "other", workspaceId: e.ws, conversationId: e.conv }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("hội thoại ghi workspace A nhưng tài khoản thuộc kết nối của workspace B → NotFound (không tin một phía)", async () => {
    const [w2] = await e.t.db
      .insert(workspaces)
      .values({ name: "B" })
      .returning();
    const [c2] = await e.t.db
      .insert(providerConnections)
      .values({
        workspaceId: w2!.id,
        provider: "fake",
        label: "cB",
        credentialsEnc: "v1:x",
      })
      .returning();
    const [aB] = await e.t.db
      .insert(socialAccounts)
      .values({
        connectionId: c2!.id,
        platform: "facebook",
        externalId: "pageB",
        displayName: "Trang B",
      })
      .returning();
    const [bad] = await e.t.db
      .insert(conversations)
      .values({
        workspaceId: e.ws,
        socialAccountId: aB!.id,
        externalId: "x",
        participantId: "p",
        participantName: "Lạ",
      })
      .returning();
    await expect(
      b.build({ ...M(), conversationId: bad!.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("module core.inbox tắt → FeatureDisabledError", async () => {
    await e.t.db.insert(workspaceFeatures).values({
      workspaceId: e.ws,
      featureKey: "core.inbox",
      enabled: false,
      updatedBy: "admin",
    });
    await expect(build()).rejects.toBeInstanceOf(FeatureDisabledError);
  });
});
