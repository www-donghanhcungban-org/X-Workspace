import type { ReactElement } from "react";
import { eq } from "drizzle-orm";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import ConversationPage from "@/app/app/[workspaceId]/conversations/[conversationId]/page";
import {
  actionLedger,
  conversations,
  messages,
  providerConnections,
  socialAccounts,
  workspaceFeatures,
} from "@/src/db/schema";

import { createWorld, type World } from "../security/attack/world";

/**
 * Nút "Yêu cầu gửi" cần `revision` của ngữ cảnh (D-142). Khi `core.inbox` tắt thì không có ngữ cảnh → không có nút gửi, và
 * trang phải nói lý do (chỉ khi người dùng còn lưu/bỏ nháp được: nháp đang có hành động chạy dở thì không hứa "bỏ nháp").
 * Trang thật render trên Postgres (PGlite) thật; chỉ thay `headers()`, `revalidatePath`, ngữ cảnh router và gốc ghép nối như `world.ts`.
 */
const live = vi.hoisted(() => ({
  world: undefined as unknown as World,
  headers: new Headers(),
}));
vi.mock("next/headers", () => ({ headers: async () => live.headers }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
// Render tĩnh bên ngoài App Router: chỉ cấp context refresh cho ô soạn.
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/src/server/container", () => ({
  createContainer: () => live.world.container,
}));
vi.mock("@/src/auth/server", () => ({ getAuth: () => live.world.auth }));
vi.mock("@/src/config/env", async (orig) => ({
  ...(await orig<typeof import("@/src/config/env")>()),
  loadEnv: () => ({}),
}));

const NOTE = "chưa thể yêu cầu gửi";
// Khớp cả thẻ nút: "Yêu cầu gửi" còn là đầu câu báo mặc định của `blockLabel`, chuỗi con trần dễ khớp nhầm.
const SEND = ">Yêu cầu gửi</button>";
const DISCARD = "Bỏ nháp";

let w: World;
let owner: { id: string; headers: Headers };

/** Một workspace + hội thoại có tin khách; tuỳ ca: tắt `core.inbox`, có nháp mở, nháp đang có hành động chạy dở. */
async function scenario(opts: {
  inboxOff: boolean;
  draft: boolean;
  /** Trạng thái hành động chạy dở của nháp (nếu có). */
  liveState?: "queued" | "dispatching" | "send_unknown" | "cancel_requested";
}) {
  const ws = (
    await w.services.workspaces.create({
      actorId: owner.id,
      name: `W-${crypto.randomUUID().slice(0, 6)}`,
    })
  ).id;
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
      externalId: `p-${ws}`,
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
  await w.db.insert(messages).values({
    workspaceId: ws,
    conversationId: cv!.id,
    socialAccountId: a!.id,
    externalId: "m1",
    direction: "incoming",
    author: "Khách",
    text: "Còn hàng không?",
    sentAt: new Date(Date.now() - 3_600_000),
  });
  let draftId: string | null = null;
  if (opts.draft) {
    const d = await w.services.drafts.create({
      actorId: owner.id,
      workspaceId: ws,
      conversationId: cv!.id,
      text: "Dạ còn ạ",
    });
    draftId = d.id;
  }
  if (opts.liveState && draftId) {
    await w.db.insert(actionLedger).values({
      workspaceId: ws,
      state: opts.liveState,
      draftId,
      draftVersion: 1,
      conversationId: cv!.id,
      recipientRef: "conv",
      textHash: "a".repeat(64),
      textBytes: 8,
      idempotencyKey: "k-live",
      createdBy: owner.id,
    });
  }
  if (opts.inboxOff)
    await w.db.insert(workspaceFeatures).values({
      workspaceId: ws,
      featureKey: "core.inbox",
      enabled: false,
      updatedBy: owner.id,
    });
  return { ws, conversationId: cv!.id };
}

const render = async (s: { ws: string; conversationId: string }) => {
  const page: ReactElement = await ConversationPage({
    params: Promise.resolve({
      workspaceId: s.ws,
      conversationId: s.conversationId,
    }),
  });
  return renderToStaticMarkup(page);
};

beforeAll(async () => {
  w = await createWorld();
  live.world = w;
  owner = await w.login("chu-ghi-chu@example.com");
  live.headers = owner.headers;
});
afterAll(async () => {
  await w.t.client.close();
});

describe("ghi chú khi không có nút gửi (D-142)", () => {
  it("tin đến giữa lúc tải luồng và dựng dấu duyệt phải hiện trong trang [F-003/AC-11]", async () => {
    const s = await scenario({ inboxOff: false, draft: true });
    const [conv] = await w.db
      .select()
      .from(conversations)
      .where(eq(conversations.id, s.conversationId));
    const build = w.services.replyContext.build.bind(w.services.replyContext);
    const spy = vi
      .spyOn(w.services.replyContext, "build")
      .mockImplementationOnce(async (input) => {
        await w.db.insert(messages).values({
          workspaceId: s.ws,
          conversationId: s.conversationId,
          socialAccountId: conv!.socialAccountId,
          externalId: `new-${crypto.randomUUID()}`,
          direction: "incoming",
          author: "Khách",
          text: "Tin xuất hiện trong lúc tải",
          sentAt: new Date(),
        });
        return build(input);
      });
    try {
      const html = await render(s);
      expect(html).toContain("Tin xuất hiện trong lúc tải");
      expect(html).toContain(SEND);
    } finally {
      spy.mockRestore();
    }
  });

  it("tên đích đổi giữa hai lần đọc: hiển thị cùng bản được gắn dấu duyệt [F-003/AC-11]", async () => {
    const s = await scenario({ inboxOff: false, draft: true });
    const [conv] = await w.db
      .select()
      .from(conversations)
      .where(eq(conversations.id, s.conversationId));
    const build = w.services.replyContext.build.bind(w.services.replyContext);
    const spy = vi
      .spyOn(w.services.replyContext, "build")
      .mockImplementationOnce(async (input) => {
        await w.db
          .update(conversations)
          .set({ participantName: "Khách mới" })
          .where(eq(conversations.id, s.conversationId));
        await w.db
          .update(socialAccounts)
          .set({ displayName: "Trang mới" })
          .where(eq(socialAccounts.id, conv!.socialAccountId));
        return build(input);
      });
    try {
      const html = await render(s);
      expect(html).toContain("Khách mới");
      expect(html).toContain("Trang mới");
      expect(html).toContain(SEND);
    } finally {
      spy.mockRestore();
    }
  });

  it("module bật, có nháp: có nút gửi và bỏ nháp, không có ghi chú", async () => {
    const html = await render(await scenario({ inboxOff: false, draft: true }));
    expect(html).toContain(SEND);
    expect(html).toContain(DISCARD);
    expect(html).not.toContain(NOTE);
  });

  it("module tắt, có nháp: ghi chú và vẫn bỏ nháp được, không có nút gửi", async () => {
    const html = await render(await scenario({ inboxOff: true, draft: true }));
    expect(html).toContain(NOTE);
    expect(html).toContain(DISCARD);
    expect(html).not.toContain(SEND);
  });

  it("module tắt, chưa có nháp: không ghi chú (chưa có gì để gửi)", async () => {
    const html = await render(await scenario({ inboxOff: true, draft: false }));
    expect(html).not.toContain(NOTE);
    expect(html).not.toContain(SEND);
  });

  it.each([
    "queued",
    "dispatching",
    "send_unknown",
    "cancel_requested",
  ] as const)(
    "module tắt, nháp có hành động %s: không hứa bỏ nháp (nút bị ẩn)",
    async (liveState) => {
      const html = await render(
        await scenario({ inboxOff: true, draft: true, liveState }),
      );
      expect(html).not.toContain(NOTE);
      expect(html).not.toContain(DISCARD);
      expect(html).not.toContain(SEND);
    },
  );
});
