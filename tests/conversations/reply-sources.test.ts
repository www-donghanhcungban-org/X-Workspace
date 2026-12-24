import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/src/auth/errors";
import {
  admitForCustomer,
  createReplySourceService,
  loadReplySources,
  MAX_REPLY_SOURCE_CHARS,
  MAX_REPLY_SOURCES,
  sameReplySourceVersions,
} from "@/src/conversations/reply-sources";
import {
  auditEvents,
  decisions,
  evidenceItems,
  members,
  messages,
  replySources,
  workspaceFeatures,
  workspaces,
} from "@/src/db/schema";
import { createMemoryBlobStore } from "@/src/evidence/blob-store";
import { createEvidenceService } from "@/src/evidence/service";
import { createKnowledgeService } from "@/src/knowledge/service";

import { type Env, setup } from "../actions/helpers";
import { seedTestUsers } from "../db/helpers";

// RM-05 (§3.4): quyền đọc của nhân viên không phải quyền chia sẻ với khách. Mặc định mọi nguồn là nội bộ.
let e: Env;
let wsB: string;
let evidence: ReturnType<typeof createEvidenceService>;
let knowledge: ReturnType<typeof createKnowledgeService>;
let svc: ReturnType<typeof createReplySourceService>;

beforeEach(async () => {
  e = await setup();
  await seedTestUsers(e.t.db, ["outsider"]);
  const [b] = await e.t.db.insert(workspaces).values({ name: "B" }).returning();
  wsB = b!.id;
  // `admin` có quyền ở CẢ hai workspace: ca vượt workspace không được dựa vào việc thiếu quyền.
  await e.t.db
    .insert(members)
    .values({ workspaceId: wsB, userId: "admin", role: "admin" });
  evidence = createEvidenceService({
    db: e.t.db,
    store: createMemoryBlobStore(),
  });
  knowledge = createKnowledgeService({ db: e.t.db, evidence });
  svc = createReplySourceService({ db: e.t.db, evidence });
});
afterEach(async () => {
  await e.t.client.close();
});

const doc = async (title: string, content: string, workspaceId = e.ws) =>
  (
    await evidence.ingestAsSystem({
      workspaceId,
      source: "document",
      externalId: title,
      content,
      contentType: "text/plain",
      observedAt: new Date("2026-11-20T00:00:00Z"),
    })
  ).itemId;
const messageEvidence = async () => {
  await evidence.backfillMessages({ workspaceId: e.ws });
  const [i] = await e.t.db
    .select()
    .from(evidenceItems)
    .where(eq(evidenceItems.source, "message"));
  return i!.id;
};
const decide = async (
  text: string,
  sourceEvidenceItemId: string,
  workspaceId = e.ws,
) => {
  const p = await knowledge.createProject({
    actorId: "admin",
    workspaceId,
    name: `P-${crypto.randomUUID()}`,
  });
  const d = await knowledge.recordDecision({
    actorId: "admin",
    workspaceId,
    projectId: p.id,
    text,
    sourceEvidenceItemId,
  });
  return { id: d.id, projectId: p.id };
};
const allow = (
  type: "evidence" | "decision",
  id: string,
  over: Partial<Parameters<typeof svc.allow>[0]> = {},
) =>
  svc.allow({
    actorId: "admin",
    workspaceId: e.ws,
    target: { type, id },
    kind: "policy",
    ...over,
  });
const load = (actorId = "member", workspaceId = e.ws) =>
  loadReplySources(e.t.db, { actorId, workspaceId });
const ids = async (workspaceId = e.ws) =>
  (await load("admin", workspaceId)).sources.map((s) => s.id);

describe("mặc định loại khi không rõ audience", () => {
  it("tài liệu và quyết định chưa ai cho phép thì không có trong nguồn trả lời khách", async () => {
    const id = await doc("Giá vốn", "Giá vốn 90.000");
    await decide("Chiết khấu nội bộ 40%", id);
    expect(await load()).toEqual({ sources: [], outdated: false });
  });

  it("dòng có audience nội bộ (mặc định của cột) bị loại", async () => {
    const id = await doc("Giá vốn", "Giá vốn 90.000");
    await e.t.db.insert(replySources).values({
      workspaceId: e.ws,
      evidenceItemId: id,
      kind: "policy",
      updatedBy: "admin",
    });
    expect(await ids()).toEqual([]);
  });

  const ok = {
    type: "evidence",
    id: "x",
    audience: "customer",
    kind: "policy",
    origin: "document",
    outdated: false,
    hash: "a".repeat(64),
    text: null,
    label: "l",
  } as const;
  it.each([
    ["audience null", { audience: null }],
    ["audience thiếu", { audience: undefined }],
    ["audience lạ", { audience: "public" }],
    ["audience khác hoa thường", { audience: "Customer" }],
    ["audience nội bộ", { audience: "internal" }],
    ["loại lạ", { kind: "memo" }],
    ["loại thiếu", { kind: null }],
    ["gốc là tin nhắn", { origin: "message" }],
    ["gốc là github", { origin: "github" }],
    ["mất gốc", { origin: null }],
    ["không có băm nội dung", { hash: null }],
    ["không rõ còn mới", { outdated: null }],
  ])("%s → loại", (_name, over) => {
    expect(admitForCustomer([{ ...ok, ...over }]).sources).toEqual([]);
    expect(admitForCustomer([ok]).sources).toHaveLength(1);
  });
});

describe("cho phép", () => {
  it("tài liệu được phép: có trong nguồn với băm của đúng phiên bản; ghi audit không kèm nội dung", async () => {
    const id = await doc("Đổi trả", "Đổi trả trong 7 ngày");
    await allow("evidence", id);
    const { sources } = await load();
    expect(sources).toEqual([
      {
        type: "evidence",
        id,
        kind: "policy",
        hash: expect.stringMatching(/^[0-9a-f]{64}$/),
        label: "Đổi trả",
        text: null,
      },
    ]);
    const [a] = await e.t.db.select().from(auditEvents);
    expect(a).toMatchObject({
      action: "reply.source_allowed",
      targetId: id,
      reason: "kind=policy",
    });
  });

  it("quyết định dẫn tài liệu: được phép riêng, không kéo theo tài liệu nguồn", async () => {
    const src = await doc("Biên bản họp", "Nội dung họp nội bộ");
    const d = await decide("Miễn phí ship từ 500k", src);
    await allow("decision", d.id);
    expect((await load()).sources).toMatchObject([
      { type: "decision", id: d.id, text: "Miễn phí ship từ 500k" },
    ]);
  });

  it("cho phép lại là lũy đẳng và đổi được loại; thu hồi thì về nội bộ", async () => {
    const id = await doc("Giờ mở cửa", "Mở cửa 8h");
    await allow("evidence", id);
    await allow("evidence", id, { kind: "reference" });
    expect((await load()).sources).toMatchObject([{ id, kind: "reference" }]);
    await svc.withdraw({
      actorId: "admin",
      workspaceId: e.ws,
      target: { type: "evidence", id },
    });
    expect(await ids()).toEqual([]);
  });

  it("chỉ quản trị viên/chủ được cho phép hoặc thu hồi; thành viên và người ngoài bị từ chối", async () => {
    const id = await doc("Đổi trả", "Đổi trả 7 ngày");
    for (const actorId of ["member", "outsider"]) {
      await expect(allow("evidence", id, { actorId })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(
        svc.withdraw({
          actorId,
          workspaceId: e.ws,
          target: { type: "evidence", id },
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(await ids()).toEqual([]);
  });

  it(`nội dung quá ${MAX_REPLY_SOURCE_CHARS} ký tự bị từ chối, đúng trần thì được`, async () => {
    await expect(
      allow("evidence", await doc("Dài", "a".repeat(2001))),
    ).rejects.toBeInstanceOf(ValidationError);
    await allow("evidence", await doc("Vừa", "a".repeat(2000)));
    expect(await ids()).toHaveLength(1);
  });

  it(`tối đa ${MAX_REPLY_SOURCES} nguồn; đổi loại của nguồn đang dùng vẫn được khi đã đầy`, async () => {
    let last = "";
    for (let i = 0; i < MAX_REPLY_SOURCES; i++) {
      last = await doc(`T${i}`, `Nội dung ${i}`);
      await allow("evidence", last);
    }
    await expect(
      allow("evidence", await doc("Thừa", "Thừa")),
    ).rejects.toBeInstanceOf(ValidationError);
    await allow("evidence", last, { kind: "reference" });
    expect(await ids()).toHaveLength(MAX_REPLY_SOURCES);
  });
});

describe("không lộ chuyện riêng của khách khác", () => {
  it("bằng chứng từ tin nhắn, và quyết định dẫn tin nhắn, không cho phép được", async () => {
    const msg = await messageEvidence();
    await expect(allow("evidence", msg)).rejects.toBeInstanceOf(
      ValidationError,
    );
    const d = await decide("Khách Lan hỏi còn hàng", msg);
    await expect(allow("decision", d.id)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("dòng ghi thẳng vào CSDL cho tin nhắn vẫn bị bộ lọc loại", async () => {
    const msg = await messageEvidence();
    const d = await decide("Khách Lan hỏi còn hàng", msg);
    const row = {
      workspaceId: e.ws,
      audience: "customer" as const,
      kind: "policy" as const,
      updatedBy: "admin",
    };
    await e.t.db.insert(replySources).values([
      { ...row, evidenceItemId: msg },
      { ...row, decisionId: d.id },
    ]);
    expect(await ids()).toEqual([]);
  });

  it("tài liệu gốc của quyết định bị xoá: không còn biết nguồn gốc nên loại", async () => {
    const src = await doc("Biên bản", "Họp");
    const d = await decide("Miễn phí ship", src);
    await allow("decision", d.id);
    expect(await ids()).toEqual([d.id]);
    await e.t.db.delete(evidenceItems).where(eq(evidenceItems.id, src));
    expect(await ids()).toEqual([]);
  });
});

describe("cô lập workspace", () => {
  it("nguồn của B không vào A dù người làm là quản trị viên của cả hai", async () => {
    const b = await doc("Đổi trả", "Chính sách của B", wsB);
    await allow("evidence", b, { workspaceId: wsB });
    expect(await ids(wsB)).toEqual([b]);
    expect(await ids()).toEqual([]);
  });

  it("không cho phép hay thu hồi được nguồn của workspace khác", async () => {
    const b = await doc("Đổi trả", "Chính sách của B", wsB);
    await expect(allow("evidence", b)).rejects.toBeInstanceOf(NotFoundError);
    await allow("evidence", b, { workspaceId: wsB });
    await expect(
      svc.withdraw({
        actorId: "admin",
        workspaceId: e.ws,
        target: { type: "evidence", id: b },
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await ids(wsB)).toEqual([b]);
  });

  it("dòng lệch workspace (trỏ nguồn của B nhưng ghi A) bị loại ở cả hai phía", async () => {
    const b = await doc("Đổi trả", "Chính sách của B", wsB);
    await e.t.db.insert(replySources).values({
      workspaceId: e.ws,
      evidenceItemId: b,
      audience: "customer",
      kind: "policy",
      updatedBy: "admin",
    });
    expect(await ids()).toEqual([]);
    expect(await ids(wsB)).toEqual([]);
  });

  it("quyết định của B ghi dưới A bị loại ở cả hai phía; không cho phép được từ A", async () => {
    const d = await decide("Chính sách của B", await doc("X", "X", wsB), wsB);
    await expect(allow("decision", d.id)).rejects.toBeInstanceOf(NotFoundError);
    await e.t.db.insert(replySources).values({
      workspaceId: e.ws,
      decisionId: d.id,
      audience: "customer",
      kind: "policy",
      updatedBy: "admin",
    });
    expect(await ids()).toEqual([]);
    expect(await ids(wsB)).toEqual([]);
  });

  it("người ngoài workspace không thấy nguồn nào", async () => {
    await allow("evidence", await doc("Đổi trả", "7 ngày"));
    expect((await load("outsider")).sources).toEqual([]);
    expect((await load("member")).sources).toHaveLength(1);
  });
});

describe("nguồn đổi", () => {
  it("tài liệu có bản mới: bản cũ bị loại và báo outdated; cho phép bản mới thì hết", async () => {
    const v1 = await doc("Đổi trả", "7 ngày");
    await allow("evidence", v1);
    const v2 = await doc("Đổi trả", "3 ngày");
    expect(await load()).toEqual({ sources: [], outdated: true });
    await allow("evidence", v2);
    await svc.withdraw({
      actorId: "admin",
      workspaceId: e.ws,
      target: { type: "evidence", id: v1 },
    });
    expect(await load()).toMatchObject({
      sources: [{ id: v2 }],
      outdated: false,
    });
  });

  it("quyết định bị thay thế: bị loại và báo outdated", async () => {
    const src = await doc("Biên bản", "Họp");
    const d = await decide("Miễn phí ship", src);
    await allow("decision", d.id);
    await knowledge.recordDecision({
      actorId: "admin",
      workspaceId: e.ws,
      projectId: d.projectId,
      text: "Hết miễn phí ship",
      sourceEvidenceItemId: src,
      supersedesId: d.id,
    });
    expect(await load()).toEqual({ sources: [], outdated: true });
  });

  it("module bằng chứng tắt: không có nguồn nào", async () => {
    await allow("evidence", await doc("Đổi trả", "7 ngày"));
    await e.t.db.insert(workspaceFeatures).values({
      workspaceId: e.ws,
      featureKey: "core.evidence",
      enabled: false,
      updatedBy: "owner",
    });
    expect((await load()).sources).toEqual([]);
  });

  it("so phiên bản: khác một trường hoặc khác số lượng là khác", () => {
    const v = {
      type: "evidence" as const,
      id: "1",
      kind: "policy" as const,
      hash: "h",
    };
    expect(sameReplySourceVersions([v], [{ ...v }])).toBe(true);
    expect(sameReplySourceVersions([], [])).toBe(true);
    expect(sameReplySourceVersions([v], [])).toBe(false);
    for (const over of [
      { id: "2" },
      { hash: "k" },
      { kind: "reference" as const },
      { type: "decision" as const },
    ])
      expect(sameReplySourceVersions([v], [{ ...v, ...over }])).toBe(false);
  });
});

describe("danh sách cho quản trị viên", () => {
  it("chỉ bản mới nhất của tài liệu, cộng bản cũ còn đang chia sẻ; không có tin nhắn hay tài liệu của B", async () => {
    const v1 = await doc("Đổi trả", "7 ngày");
    await allow("evidence", v1);
    const v2 = await doc("Đổi trả", "3 ngày");
    await messageEvidence();
    await doc("Của B", "B", wsB);
    const list = await svc.listDocuments({
      actorId: "admin",
      workspaceId: e.ws,
    });
    expect(
      list.map(({ id, sharedAs, outdated }) => ({ id, sharedAs, outdated })),
    ).toEqual([
      { id: v1, sharedAs: "policy", outdated: true },
      { id: v2, sharedAs: null, outdated: false },
    ]);
    await expect(
      svc.listDocuments({ actorId: "outsider", workspaceId: e.ws }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("loại chia sẻ của quyết định chỉ trả quyết định đang được phép của workspace", async () => {
    const d = await decide("Miễn phí ship", await doc("Biên bản", "Họp"));
    const ask = (workspaceId: string) =>
      svc.decisionKinds({
        actorId: "admin",
        workspaceId,
        decisionIds: [d.id],
      });
    expect(await ask(e.ws)).toEqual(new Map());
    await allow("decision", d.id);
    expect(await ask(e.ws)).toEqual(new Map([[d.id, "policy"]]));
    expect(await ask(wsB)).toEqual(new Map());
    expect(await e.t.db.select().from(decisions)).toHaveLength(1);
    expect(await e.t.db.select().from(messages)).toHaveLength(1);
  });
});
