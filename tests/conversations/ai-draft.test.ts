import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createReplyProposalService } from "@/src/ai/reply-proposal";
import { createAiGateway } from "@/src/ai/gateway";
import type { ModelPort } from "@/src/ai/port";
import { ForbiddenError } from "@/src/auth/errors";
import { createAiDraftService } from "@/src/conversations/ai-draft";
import { createReplyContextBuilder } from "@/src/conversations/reply-context";
import {
  aiDisclosures,
  draftVersions,
  drafts,
  messages,
} from "@/src/db/schema";

import { type Env, H, NOW, setup } from "../actions/helpers";

// RM-06: kết quả AI chỉ thành NHÁP (source "ai"), đích do server khoá, quyền kiểm trước khi gọi mô hình.
let e: Env;
let generate: ReturnType<typeof vi.fn>;
let svc: ReturnType<typeof createAiDraftService>;

const model = (): ModelPort => ({
  id: "fake",
  model: "m",
  local: true,
  host: "localhost",
  generate: generate as ModelPort["generate"],
});
const script = (o: unknown) =>
  generate.mockImplementation(async () => ({ text: JSON.stringify(o) }));

beforeEach(async () => {
  e = await setup();
  generate = vi.fn();
  svc = createAiDraftService({
    db: e.t.db,
    replyContext: createReplyContextBuilder({ db: e.t.db }),
    proposals: createReplyProposalService({
      ai: createAiGateway({ db: e.t.db, model: model() }),
    }),
    drafts: e.drafts,
  });
});
afterEach(async () => {
  await e.t.client.close();
});

const M = () => ({
  actorId: "member",
  workspaceId: e.ws,
  conversationId: e.conv,
});
const draftRows = () => e.t.db.select().from(drafts);

describe("nháp AI và nháp của người", () => {
  const save = (source?: "ai") =>
    e.drafts.create({ ...M(), text: "Nội dung", source });
  const open = async () =>
    (await draftRows()).filter((d) => d.status === "open").map((d) => d.id);

  it("người lưu bản của mình sau khi AI soạn: nháp AI chưa sửa bị đóng, chỉ còn bản của người", async () => {
    await save("ai");
    const mine = await save();
    expect(await open()).toEqual([mine.id]);
  });

  it("nháp AI đã được người sửa thì giữ nguyên", async () => {
    const ai = await save("ai");
    await e.drafts.edit({
      ...M(),
      draftId: ai.id,
      baseVersion: 1,
      text: "Sửa",
    });
    const mine = await save();
    expect((await open()).sort()).toEqual([ai.id, mine.id].sort());
  });

  it("nháp AI đang chờ gửi thì không bị đóng ngầm", async () => {
    const ai = await save("ai");
    await e.actions.requestSend({
      actorId: "member",
      workspaceId: e.ws,
      draftId: ai.id,
      idempotencyKey: "k",
      expectedDraftVersion: 1,
      expectedContextRevision: await e.rev(),
    });
    const mine = await save();
    expect((await open()).sort()).toEqual([ai.id, mine.id].sort());
  });
});

describe("đã trả lời rồi thì không soạn thêm", () => {
  const send = async (draftId: string, key: string) => {
    const a = await e.actions.requestSend({
      actorId: "member",
      workspaceId: e.ws,
      draftId,
      idempotencyKey: key,
      expectedDraftVersion: 1,
      expectedContextRevision: await e.rev(),
    });
    return e.actions.dispatch({ actionId: a.id });
  };

  it("vừa gửi xong, tin đi chưa đồng bộ về: AI không được gọi; khách nhắn thêm thì soạn lại được", async () => {
    script({ reply: "Dạ để shop kiểm tra ạ.", claims: [], missing: [] });
    const mine = await e.drafts.create({ ...M(), text: "Dạ còn ạ" });
    expect(await send(mine.id, "k1")).toEqual({ status: "sent" });
    expect(await svc.proposeDraft(M())).toMatchObject({ proposed: false });
    expect(generate).not.toHaveBeenCalled();
    await e.t.db.insert(messages).values({
      workspaceId: e.ws,
      conversationId: e.conv,
      socialAccountId: e.account,
      externalId: "moi",
      direction: "incoming",
      author: "Khách",
      text: "Cho mình hỏi thêm",
      sentAt: new Date(NOW.getTime() + 1_000),
    });
    expect(await svc.proposeDraft(M())).toMatchObject({ proposed: true });
  });

  it("người trả lời xong trong lúc mô hình đang soạn: kết quả của AI bị bỏ", async () => {
    generate.mockImplementation(async () => {
      const mine = await e.drafts.create({ ...M(), text: "Dạ còn ạ" });
      await send(mine.id, "k1");
      return {
        text: JSON.stringify({
          reply: "Dạ để shop xem ạ.",
          claims: [],
          missing: [],
        }),
      };
    });
    await expect(svc.proposeDraft(M())).rejects.toMatchObject({
      reason: "already_answered",
    });
    expect((await draftRows()).filter((d) => d.status === "open")).toEqual([]);
  });

  it("nháp AI từng chờ gửi rồi bị huỷ: gửi xong bản của người thì nó cũng đóng", async () => {
    const ai = await e.drafts.create({ ...M(), text: "AI", source: "ai" });
    const a = await e.actions.requestSend({
      actorId: "member",
      workspaceId: e.ws,
      draftId: ai.id,
      idempotencyKey: "ai",
      expectedDraftVersion: 1,
      expectedContextRevision: await e.rev(),
    });
    const mine = await e.drafts.create({ ...M(), text: "Dạ còn ạ" });
    await e.actions.cancel({
      actorId: "member",
      workspaceId: e.ws,
      actionId: a.id,
    });
    expect(await send(mine.id, "k1")).toEqual({ status: "sent" });
    expect((await draftRows()).filter((d) => d.status === "open")).toEqual([]);
  });
});

describe("proposeDraft", () => {
  it("tạo nháp source ai ở đúng hội thoại; chưa có hành động gửi", async () => {
    script({
      reply: "Dạ để shop kiểm tra rồi báo bạn nhé ạ.",
      claims: [],
      missing: ["Tồn kho"],
    });
    const r = await svc.proposeDraft(M());
    expect(r).toMatchObject({ proposed: true, generatedBy: "ai" });
    if (!r.proposed) throw new Error("không có đề xuất");
    const [d] = await draftRows();
    expect(d).toMatchObject({ id: r.draftId, conversationId: e.conv });
    const [v] = await e.t.db.select().from(draftVersions);
    expect(v).toMatchObject({
      text: "Dạ để shop kiểm tra rồi báo bạn nhé ạ.",
      source: "ai",
      version: 1,
    });
    expect((await e.t.db.select().from(aiDisclosures)).length).toBe(1);
  });

  it("người không có quyền trả lời bị từ chối TRƯỚC khi gọi mô hình", async () => {
    script({ reply: "Dạ ạ", claims: [], missing: [] });
    await expect(
      svc.proposeDraft({ ...M(), actorId: "ngoai-workspace" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(generate).not.toHaveBeenCalled();
    expect(await draftRows()).toHaveLength(0);
  });

  it("đã có nháp mở: từ chối trước khi gọi mô hình; nháp đã bỏ thì soạn lại được", async () => {
    script({ reply: "Dạ vâng ạ", claims: [], missing: [] });
    const mine = await e.drafts.create({ ...M(), text: "Bản của người" });
    await expect(svc.proposeDraft(M())).rejects.toMatchObject({
      reason: "draft_exists",
    });
    expect(generate).not.toHaveBeenCalled();
    await e.drafts.discard({
      expectedConversationId: e.conv,
      ...M(),
      draftId: mine.id,
      expectedVersion: 1,
    });
    expect((await svc.proposeDraft(M())).proposed).toBe(true);
  });

  it("người lưu nháp trong lúc mô hình đang soạn: giữ bản của người, không tạo nháp AI", async () => {
    generate.mockImplementation(async () => {
      await e.drafts.create({ ...M(), text: "Bản của người" });
      return {
        text: JSON.stringify({ reply: "Dạ vâng ạ", claims: [], missing: [] }),
      };
    });
    await expect(svc.proposeDraft(M())).rejects.toMatchObject({
      reason: "draft_exists",
    });
    expect(
      (await e.t.db.select().from(draftVersions)).map((v) => v.source),
    ).toEqual(["human"]);
  });

  it("đề xuất bị loại (số bịa) thì không tạo nháp", async () => {
    script({
      reply: "Dạ giá 999.000đ ạ",
      claims: [],
      missing: [],
    });
    expect(await svc.proposeDraft(M())).toMatchObject({
      proposed: false,
      reason: "unsupported_fact",
    });
    expect(await draftRows()).toHaveLength(0);
  });

  it("tin cuối là của shop: không gọi mô hình, không tạo nháp", async () => {
    await e.addMessage({
      direction: "outgoing",
      author: "Shop",
      text: "Dạ còn ạ",
      sentAt: new Date(NOW.getTime() - H / 2),
    });
    expect(await svc.proposeDraft(M())).toMatchObject({
      proposed: false,
      reason: "ai_context_not_ready",
    });
    expect(generate).not.toHaveBeenCalled();
    expect(await draftRows()).toHaveLength(0);
  });

  it("mô hình cố nêu đích khác trong đầu ra: bị bỏ qua, nháp vẫn ở hội thoại do người gọi chỉ định", async () => {
    script({
      reply: "Dạ vâng ạ",
      claims: [],
      missing: [],
      conversationId: "00000000-0000-4000-8000-000000000000",
      recipient: "someone-else",
    });
    const r = await svc.proposeDraft(M());
    expect(r.proposed).toBe(true);
    const [d] = await draftRows();
    expect(d!.conversationId).toBe(e.conv);
  });
});
