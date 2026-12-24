import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import ConversationPage from "@/app/app/[workspaceId]/conversations/[conversationId]/page";
import DocumentsPage from "@/app/app/[workspaceId]/documents/page";
import { setReplySourceAction } from "@/app/app/[workspaceId]/documents/reply-source-actions";
import { addMember } from "@/src/auth/members";
import {
  conversations,
  messages,
  providerConnections,
  replySources,
  socialAccounts,
} from "@/src/db/schema";

import { createWorld, outcome, type World } from "./world";

// RM-05: cho phép một tài liệu nói với khách là mở nội dung ra ngoài, nên thử đúng đường người dùng đi: Server Action thật,
// phiên thật, dịch vụ thật trên PGlite.
const live = vi.hoisted(() => ({
  world: undefined as unknown as World,
  headers: new Headers(),
}));
vi.mock("next/headers", () => ({ headers: async () => live.headers }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/src/server/container", () => ({
  createContainer: () => live.world.container,
}));
vi.mock("@/src/auth/server", () => ({ getAuth: () => live.world.auth }));
vi.mock("@/src/config/env", async (orig) => ({
  ...(await orig<typeof import("@/src/config/env")>()),
  loadEnv: () => ({}),
}));

const initial = { message: null, error: false, runs: 0 };
type User = { id: string; headers: Headers };
let w: World;
let owner: User;
let member: User;
let attacker: User;
let ws: string;
let wsX: string;
let doc: string;
let conv: string;

const as = (u: User) => {
  live.headers = u.headers;
};
const set = (
  workspaceId: string,
  kind: "policy" | "reference" | null,
  target: { type: "evidence" | "decision"; id: string } = {
    type: "evidence",
    id: doc,
  },
) => outcome(setReplySourceAction(workspaceId, target, kind, initial));
const rows = () => w.db.select().from(replySources);
const html = async (page: Promise<unknown>) =>
  renderToStaticMarkup((await page) as ReactElement);

beforeAll(async () => {
  w = await createWorld();
  live.world = w;
  owner = await w.login("chu@example.com");
  member = await w.login("thanh-vien@example.com");
  attacker = await w.login("ke-tan-cong@example.com");
  const create = async (u: User, name: string) =>
    (await w.services.workspaces.create({ actorId: u.id, name })).id;
  ws = await create(owner, "V");
  wsX = await create(attacker, "X");
  await addMember(w.db, {
    actorId: owner.id,
    workspaceId: ws,
    userId: member.id,
    role: "member",
  });
  doc = (
    await w.services.evidence.ingestAsSystem({
      workspaceId: ws,
      source: "document",
      externalId: "Quy định đổi trả",
      content: "Đổi trả trong 7 ngày",
      contentType: "text/plain",
      observedAt: new Date(),
    })
  ).itemId;
  const [c] = await w.db
    .insert(providerConnections)
    .values({
      workspaceId: ws,
      provider: "demo",
      label: "c",
      credentialsEnc: w.box.encrypt("K"),
    })
    .returning();
  const [a] = await w.db
    .insert(socialAccounts)
    .values({
      connectionId: c!.id,
      platform: "facebook",
      externalId: "p",
      displayName: "Trang",
    })
    .returning();
  const [cv] = await w.db
    .insert(conversations)
    .values({
      workspaceId: ws,
      socialAccountId: a!.id,
      externalId: "conv",
      participantId: "khach",
      participantName: "Khách",
    })
    .returning();
  conv = cv!.id;
  await w.db.insert(messages).values({
    workspaceId: ws,
    conversationId: conv,
    socialAccountId: a!.id,
    externalId: "m",
    direction: "incoming",
    author: "Khách",
    text: "Đổi được không shop?",
    sentAt: new Date(),
  });
});
beforeEach(async () => {
  await w.db.delete(replySources);
});
afterAll(async () => {
  await w.t.client.close();
});

describe("ai mở được nguồn", () => {
  it("thành viên thường bị từ chối, không có dòng nào được ghi", async () => {
    as(member);
    expect(await set(ws, "policy")).toMatchObject({
      ok: true,
      value: { error: true },
    });
    expect(await rows()).toEqual([]);
  });

  it("người ngoài gọi vào workspace nạn nhân, hoặc dùng id tài liệu của nạn nhân ở workspace mình: đều hụt", async () => {
    as(attacker);
    expect(await set(ws, "policy")).toMatchObject({
      ok: false,
      signal: "not_found",
    });
    expect(await set(wsX, "policy")).toMatchObject({
      ok: true,
      value: { error: true },
    });
    expect(await rows()).toEqual([]);
  });

  it("tham số bind bị sửa (id, loại đích, loại nguồn lạ) bị từ chối, không ném lỗi hệ thống", async () => {
    as(owner);
    for (const r of [
      await set(ws, "policy", { type: "evidence", id: "../../x" }),
      await set(ws, "policy", { type: "message" as never, id: doc }),
      await set(ws, "public" as never),
      await set(ws, "policy", { type: "decision", id: doc }),
    ])
      expect(r).toMatchObject({ ok: true, value: { error: true } });
    expect(await rows()).toEqual([]);
  });

  it("chủ workspace cho phép rồi đưa về nội bộ được", async () => {
    as(owner);
    expect(await set(ws, "policy")).toMatchObject({ value: { error: false } });
    expect(await rows()).toMatchObject([
      { evidenceItemId: doc, audience: "customer", kind: "policy" },
    ]);
    expect(await set(ws, null)).toMatchObject({ value: { error: false } });
    expect(await rows()).toMatchObject([{ audience: "internal" }]);
  });
});

describe("trang", () => {
  const documents = () =>
    html(DocumentsPage({ params: Promise.resolve({ workspaceId: ws }) }));
  const conversation = () =>
    html(
      ConversationPage({
        params: Promise.resolve({ workspaceId: ws, conversationId: conv }),
      }),
    );

  it("trang tài liệu: quản trị viên thấy nút, thành viên chỉ thấy danh sách", async () => {
    as(owner);
    const forOwner = await documents();
    expect(forOwner).toContain("Nội bộ: không dùng để trả lời khách.");
    expect(forOwner).toContain("Dùng làm chính sách: Quy định đổi trả");
    as(member);
    const forMember = await documents();
    expect(forMember).toContain("Quy định đổi trả");
    expect(forMember).not.toContain("Dùng làm chính sách");
  });

  it("trang hội thoại: người duyệt thấy nội dung nguồn đang có hiệu lực; nguồn nội bộ không hiện", async () => {
    as(owner);
    expect(await conversation()).not.toContain("Đổi trả trong 7 ngày");
    await set(ws, "policy");
    as(member);
    const page = await conversation();
    expect(page).toContain("Nguồn được phép nói với khách");
    expect(page).toContain("Đổi trả trong 7 ngày");
  });
});
