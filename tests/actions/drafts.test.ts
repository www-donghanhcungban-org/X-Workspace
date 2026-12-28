import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/src/auth/errors";
import { createDraftService, MAX_DRAFT_CHARS } from "@/src/actions/drafts";
import { DRAFT_TEXT_MESSAGE } from "@/src/actions/limits";
import {
  conversations,
  draftVersions,
  drafts,
  members,
  providerConnections,
  socialAccounts,
  workspaces,
} from "@/src/db/schema";
import { ValidationError } from "@/src/providers/types";

import { createTestDb, seedTestUsers } from "../db/helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
let ws: string;
let wsB: string;
let conv: string;
let convB: string;
const svc = () => createDraftService({ db: t.db });
const M = { actorId: "member", workspaceId: "" };

async function conversation(workspaceId: string, ext: string) {
  const [c] = await t.db
    .insert(providerConnections)
    .values({
      workspaceId,
      provider: "demo",
      label: `c${ext}`,
      credentialsEnc: "v1:x",
    })
    .returning();
  const [a] = await t.db
    .insert(socialAccounts)
    .values({
      connectionId: c!.id,
      platform: "facebook",
      externalId: ext,
      displayName: ext,
    })
    .returning();
  const [cv] = await t.db
    .insert(conversations)
    .values({
      workspaceId,
      socialAccountId: a!.id,
      externalId: `conv-${ext}`,
      participantId: "u",
      participantName: "Lan",
    })
    .returning();
  return cv!.id;
}
const create = (text = "Dạ còn ạ", over: Record<string, unknown> = {}) =>
  svc().create({ ...M, conversationId: conv, text, ...over });

beforeEach(async () => {
  t = await createTestDb();
  await seedTestUsers(t.db, ["member", "other", "outsider"]);
  const [a] = await t.db.insert(workspaces).values({ name: "A" }).returning();
  const [b] = await t.db.insert(workspaces).values({ name: "B" }).returning();
  ws = a!.id;
  wsB = b!.id;
  M.workspaceId = ws;
  await t.db.insert(members).values([
    { workspaceId: ws, userId: "member", role: "member" },
    { workspaceId: ws, userId: "other", role: "member" },
    { workspaceId: wsB, userId: "outsider", role: "owner" },
  ]);
  conv = await conversation(ws, "pa");
  convB = await conversation(wsB, "pb");
});
afterEach(async () => {
  await t.client.close();
});

describe("bản nháp", () => {
  it("biên nhận sửa nháp phải thuộc đúng hội thoại, kể cả cùng workspace", async () => {
    const draft = await svc().create({
      ...M,
      workspaceId: ws,
      conversationId: conv,
      text: "A",
    });
    const other = await conversation(ws, "other");
    await expect(
      svc().edit({
        ...M,
        workspaceId: ws,
        draftId: draft.id,
        expectedConversationId: other,
        baseVersion: 1,
        text: "B",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(
      await svc().get({ ...M, workspaceId: ws, draftId: draft.id }),
    ).toMatchObject({ currentVersion: 1, text: "A" });
  });

  it("member soạn được; nháp mới ở phiên bản 1, nguồn human, trạng thái open; chuẩn hoá NFC", async () => {
    const d = await create("  Dạ còn hàng ạ ".normalize("NFD"));
    expect(d).toMatchObject({
      conversationId: conv,
      status: "open",
      currentVersion: 1,
      text: "Dạ còn hàng ạ",
      source: "human",
      createdBy: "member",
    });
  });

  it("mỗi lần sửa tạo phiên bản mới, giữ nguyên lịch sử; có thể đánh dấu nguồn ai", async () => {
    const d = await create("bản một");
    const d2 = await svc().edit({
      ...M,
      draftId: d.id,
      baseVersion: 1,
      text: "bản hai",
    });
    const d3 = await svc().edit({
      ...M,
      actorId: "other",
      draftId: d.id,
      baseVersion: 2,
      text: "bản ba",
      source: "ai",
    });
    expect([d2.currentVersion, d3.currentVersion]).toEqual([2, 3]);
    const full = await svc().get({ ...M, draftId: d.id });
    expect(full.text).toBe("bản ba");
    expect(
      full.versions.map((v) => [v.version, v.text, v.source, v.createdBy]),
    ).toEqual([
      [1, "bản một", "human", "member"],
      [2, "bản hai", "human", "member"],
      [3, "bản ba", "ai", "other"],
    ]);
  });

  it("hai người sửa cùng phiên bản nền: chỉ một thắng, người kia nhận xung đột, không mất bản nào", async () => {
    const d = await create("gốc");
    const results = await Promise.allSettled([
      svc().edit({ ...M, draftId: d.id, baseVersion: 1, text: "của member" }),
      svc().edit({
        ...M,
        actorId: "other",
        draftId: d.id,
        baseVersion: 1,
        text: "của other",
      }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = results.find(
      (r) => r.status === "rejected",
    ) as PromiseRejectedResult;
    expect(lost.reason).toBeInstanceOf(ConflictError);
    expect(lost.reason.reason).toBe("version_conflict");
    const versions = await t.db
      .select()
      .from(draftVersions)
      .where(eq(draftVersions.draftId, d.id));
    expect(versions.map((v) => v.version).sort()).toEqual([1, 2]);
  });

  it("sửa dựa vào phiên bản cũ bị xung đột; thông báo nêu phiên bản hiện tại", async () => {
    const d = await create();
    await svc().edit({ ...M, draftId: d.id, baseVersion: 1, text: "mới" });
    await expect(
      svc().edit({ ...M, draftId: d.id, baseVersion: 1, text: "cũ" }),
    ).rejects.toMatchObject({
      reason: "version_conflict",
      message: expect.stringContaining("phiên bản 2"),
    });
  });

  it("lưu lại đúng chữ vừa lưu (phản hồi trước bị mất): trả nháp đã có, không tạo nháp trùng", async () => {
    const d = await create("Dạ còn ạ");
    const again = await create("  Dạ còn ạ ");
    expect(again.id).toBe(d.id);
    // Hai lần bấm chồng nhau cũng chỉ một nháp.
    const [x, y] = await Promise.all([create("Giá 90k"), create("Giá 90k")]);
    expect(x.id).toBe(y.id);
    expect(await t.db.select().from(drafts)).toHaveLength(2);
  });

  it("mã tạo nháp: mất phản hồi rồi đổi chữ chỉ thêm một phiên bản, kể cả bấm lại", async () => {
    const creationId = randomUUID();
    const first = await create("bản đầu", { creationId });
    const retry = { creationId, retry: true };
    expect((await create("bản đầu", retry)).currentVersion).toBe(1);
    const next = await create("bản sửa", retry);
    expect(next).toMatchObject({
      id: first.id,
      currentVersion: 2,
      text: "bản sửa",
    });
    expect(await create("bản sửa", retry)).toMatchObject({
      id: first.id,
      currentVersion: 2,
    });
    expect(await t.db.select().from(drafts)).toHaveLength(1);
    const full = await svc().get({ ...M, draftId: first.id });
    expect(full.versions.map((v) => v.text)).toEqual(["bản đầu", "bản sửa"]);
    await expect(create("bản đầu", retry)).rejects.toMatchObject({
      reason: "version_conflict",
    });
  });

  it("hai tab lưu cùng chữ: mất phản hồi ở tab thứ hai rồi sửa không tạo thêm nháp", async () => {
    const first = await create("A", { creationId: randomUUID() });
    const secondTab = { creationId: randomUUID() };
    expect((await create("A", secondTab)).id).toBe(first.id);
    const retry = { ...secondTab, retry: true };
    expect((await create("A", retry)).id).toBe(first.id);
    await expect(create("B", retry)).rejects.toMatchObject({
      reason: "draft_exists",
    });
    expect(await t.db.select().from(drafts)).toHaveLength(1);
    expect(await svc().get({ ...M, draftId: first.id })).toMatchObject({
      currentVersion: 1,
      text: "A",
    });
  });

  it("hai lần thử lại đến ngược thứ tự khi lần đầu không tới máy chủ", async () => {
    const retry = { creationId: randomUUID(), retry: true };
    const latest = await create("C", retry);
    await expect(create("B", retry)).rejects.toMatchObject({
      reason: "version_conflict",
    });
    expect(await create("C", retry)).toMatchObject({
      id: latest.id,
      currentVersion: 1,
      text: "C",
    });
    expect(await t.db.select().from(draftVersions)).toHaveLength(1);
  });

  it("mã tạo nháp: yêu cầu đầu đến muộn hoặc bản đã sửa ở tab khác không ghi đè được", async () => {
    const creationId = randomUUID();
    const d = await create("B", { creationId, retry: true });
    await expect(create("A", { creationId })).rejects.toMatchObject({
      reason: "version_conflict",
    });
    await svc().edit({
      ...M,
      draftId: d.id,
      actorId: "other",
      baseVersion: 1,
      text: "C",
    });
    await expect(
      create("D", { creationId, retry: true }),
    ).rejects.toMatchObject({ reason: "version_conflict" });
    expect((await svc().get({ ...M, draftId: d.id })).text).toBe("C");
  });

  it("mã tạo nháp không dùng lại được cho người, hội thoại, workspace khác hay nháp đã đóng", async () => {
    const creationId = randomUUID();
    const draft = await create("A", { creationId });
    const retry = { creationId, retry: true };
    for (const other of [
      { actorId: "other" },
      { conversationId: await conversation(ws, "third") },
      { workspaceId: wsB, actorId: "outsider", conversationId: convB },
    ]) {
      await expect(create("A", { ...retry, ...other })).rejects.toBeInstanceOf(
        ConflictError,
      );
    }
    await svc().discard({
      expectedConversationId: conv,
      ...M,
      draftId: draft.id,
      expectedVersion: 1,
    });
    await expect(create("B", retry)).rejects.toMatchObject({
      reason: "draft_closed",
    });
    await expect(create("B", { creationId: "sai" })).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(await t.db.select().from(drafts)).toHaveLength(1);
  });

  it("chữ khác, người khác, nháp AI hay nháp đã đóng thì vẫn là nháp riêng", async () => {
    const d = await create();
    expect((await create("Dạ hết ạ")).id).not.toBe(d.id);
    const other = await create(undefined, { actorId: "other" });
    expect(other.id).not.toBe(d.id);
    await svc().discard({
      expectedConversationId: conv,
      ...M,
      draftId: d.id,
      expectedVersion: 1,
    });
    const fresh = await create();
    expect([d.id, other.id]).not.toContain(fresh.id);
    const ai = await create("AI viết", { source: "ai" });
    expect((await create("AI viết")).id).not.toBe(ai.id);
  });

  it("lưu lại chữ của mình sau khi người khác vừa lưu nháp: nháp của mình lên đầu, vì trang hiện nháp mở mới nhất", async () => {
    let at = Date.UTC(2026, 11, 25);
    const s = createDraftService({
      db: t.db,
      now: () => new Date((at += 1000)),
    });
    const top = async () =>
      (await s.listForConversation({ ...M, conversationId: conv }))[0];
    const mine = { ...M, conversationId: conv, text: "của member" };
    const theirs = { ...mine, actorId: "other" };

    const d = await s.create(mine);
    await s.create({ ...theirs, text: "của other" });
    await s.create(mine);
    expect(await top()).toMatchObject({ id: d.id, text: "của member" });

    const edit = { ...M, draftId: d.id, baseVersion: 1, text: "member sửa" };
    await s.edit(edit);
    await s.create({ ...theirs, text: "other viết thêm" });
    await s.edit(edit);
    expect(await top()).toMatchObject({ id: d.id, text: "member sửa" });
  });

  it("cùng chữ nhưng ở hội thoại khác, hoặc nháp đã sửa sang chữ khác, thì tạo nháp mới", async () => {
    const d = await create();
    const conv2 = await conversation(ws, "pa2");
    const elsewhere = await create(undefined, { conversationId: conv2 });
    expect(elsewhere).toMatchObject({ conversationId: conv2 });
    expect(elsewhere.id).not.toBe(d.id);

    await svc().edit({ ...M, draftId: d.id, baseVersion: 1, text: "chữ mới" });
    const again = await create();
    expect(again).toMatchObject({ currentVersion: 1, text: "Dạ còn ạ" });
    expect(again.id).not.toBe(d.id);
  });

  it("sửa lại đúng chữ vừa lưu từ cùng phiên bản nền: coi như đã lưu; người khác thì vẫn xung đột", async () => {
    const d = await create();
    const save = (over: Record<string, unknown> = {}) =>
      svc().edit({
        ...M,
        draftId: d.id,
        baseVersion: 1,
        text: "mới",
        ...over,
      });
    await save();
    expect(await save()).toMatchObject({ currentVersion: 2, text: "mới" });
    expect(await t.db.select().from(draftVersions)).toHaveLength(2);
    await expect(save({ actorId: "other" })).rejects.toMatchObject({
      reason: "version_conflict",
    });
    await save({ baseVersion: 2, text: "mới hơn" });
    await expect(save()).rejects.toMatchObject({ reason: "version_conflict" });
  });

  it("AUD-CODE-068: bỏ nháp chỉ đúng phiên bản và hội thoại, không đổi nội dung khi xung đột", async () => {
    const draft = await create("A");
    const v2 = await svc().edit({
      ...M,
      draftId: draft.id,
      baseVersion: 1,
      text: "B",
    });
    expect(v2.currentVersion).toBe(2);
    const target = { ...M, draftId: draft.id, expectedConversationId: conv };
    await expect(
      svc().discard({ ...target, expectedVersion: 1 }),
    ).rejects.toMatchObject({ reason: "version_conflict" });
    await expect(
      svc().discard({
        ...target,
        expectedVersion: 2,
        expectedConversationId: await conversation(ws, "discard-other"),
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    for (const version of [0, -1, 1.5, Number.NaN]) {
      await expect(
        svc().discard({ ...target, expectedVersion: version }),
      ).rejects.toBeInstanceOf(ValidationError);
    }
    const unchanged = await svc().get({ ...M, draftId: draft.id });
    expect(unchanged).toMatchObject({
      status: "open",
      currentVersion: 2,
      text: "B",
    });
    expect(unchanged.versions.map((v) => v.text)).toEqual(["A", "B"]);
    expect(
      await svc().discard({ ...target, expectedVersion: 2 }),
    ).toMatchObject({ status: "discarded", currentVersion: 2, text: "B" });
  });

  it("nháp đã bỏ hoặc đã gửi không sửa được và không bỏ lại được", async () => {
    const d = await create();
    const off = await svc().discard({
      expectedConversationId: conv,
      ...M,
      draftId: d.id,
      expectedVersion: 1,
    });
    expect(off.status).toBe("discarded");
    await expect(
      svc().edit({ ...M, draftId: d.id, baseVersion: 1, text: "x" }),
    ).rejects.toMatchObject({ reason: "draft_closed" });
    await expect(
      svc().discard({
        expectedConversationId: conv,
        ...M,
        draftId: d.id,
        expectedVersion: 1,
      }),
    ).rejects.toMatchObject({
      reason: "draft_closed",
    });
    const e = await create();
    await t.db
      .update(drafts)
      .set({ status: "sent" })
      .where(eq(drafts.id, e.id));
    await expect(
      svc().edit({ ...M, draftId: e.id, baseVersion: 1, text: "x" }),
    ).rejects.toMatchObject({ reason: "draft_closed" });
  });

  it("kiểm nội dung: rỗng, chỉ khoảng trắng, quá dài bị từ chối; đúng trần được nhận", async () => {
    // Thông điệp dịch vụ phải khớp thông điệp client (schema dùng chung) — đổi một bên là test đỏ.
    for (const text of ["", "   ", "x".repeat(MAX_DRAFT_CHARS + 1)])
      await expect(create(text)).rejects.toThrow(DRAFT_TEXT_MESSAGE);
    await expect(create("x".repeat(MAX_DRAFT_CHARS))).resolves.toBeDefined();
    const d = await create();
    for (const baseVersion of [0, -1, 1.5, Number.NaN])
      await expect(
        svc().edit({ ...M, draftId: d.id, baseVersion, text: "x" }),
      ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      svc().edit({ ...M, draftId: d.id, baseVersion: 1, text: "   " }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("hội thoại workspace khác hoặc id lạ là NotFound; người ngoài bị Forbidden; không để lại dòng nào", async () => {
    await expect(create("x", { conversationId: convB })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(create("x", { conversationId: "lạ" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(create("x", { actorId: "outsider" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(await t.db.select().from(drafts)).toHaveLength(0);
    const d = await create();
    await expect(
      svc().get({ actorId: "outsider", workspaceId: wsB, draftId: d.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      svc().edit({
        actorId: "outsider",
        workspaceId: wsB,
        draftId: d.id,
        baseVersion: 1,
        text: "x",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(svc().get({ ...M, draftId: "lạ" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("liệt kê nháp của hội thoại, mới sửa trước; xoá hội thoại xoá luôn nháp và phiên bản", async () => {
    const a = await create("a");
    const b = await create("b");
    await svc().edit({ ...M, draftId: a.id, baseVersion: 1, text: "a2" });
    expect(
      (await svc().listForConversation({ ...M, conversationId: conv })).map(
        (d) => d.id,
      ),
    ).toEqual([a.id, b.id]);
    await t.db.delete(conversations).where(eq(conversations.id, conv));
    expect(await t.db.select().from(drafts)).toHaveLength(0);
    expect(await t.db.select().from(draftVersions)).toHaveLength(0);
  });

  it("CHECK của CSDL từ chối phiên bản trùng, nguồn lạ và nội dung rỗng", async () => {
    const d = await create();
    const base = { workspaceId: ws, draftId: d.id, createdBy: "u" };
    for (const row of [
      { ...base, version: 1, text: "trùng", source: "human" as const },
      { ...base, version: 5, text: "x", source: "bot" as never },
      { ...base, version: 6, text: "   ", source: "human" as const },
    ])
      await expect(t.db.insert(draftVersions).values(row)).rejects.toThrow();
  });
});
