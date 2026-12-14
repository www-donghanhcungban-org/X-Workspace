import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createConversationSync } from "@/src/conversations/sync";
import {
  conversations,
  messages,
  providerConnections,
  socialAccounts,
  workspaces,
} from "@/src/db/schema";
import { SocialApiError } from "@/src/providers/socialapi";
import type { ProviderMessage, SocialProvider } from "@/src/providers/types";

import { createTestDb } from "../db/helpers";

// RM-04, AC-RM-17 (docs/work/2026-12-06-reliable-messaging-agent): hội thoại mới nhất A đã đồng bộ, hội thoại cũ hơn B từng
// lỗi → các lượt sau PHẢI thử lại B (không được dừng ở A vì "không có gì mới" rồi bỏ rơi B mãi mãi).
const T0 = Date.UTC(2026, 10, 22, 8, 0, 0);
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
const m = (id: string, min: number): ProviderMessage => ({
  id,
  identityWeak: false,
  providerMessageId: `uuid-${id}`,
  direction: "incoming",
  author: "Lan",
  text: `tin ${id}`,
  sentAt: at(min),
});

interface Conv {
  id: string;
  msgs: ProviderMessage[];
}

function fakeProvider(convs: Conv[]) {
  const failing = new Set<string>();
  const lastOf = (c: Conv) =>
    c.msgs
      .map((x) => x.sentAt)
      .sort()
      .at(-1)!;
  const listMessages = vi.fn(
    async ({ conversationId }: { conversationId: string }) => {
      if (failing.has(conversationId))
        throw new SocialApiError("lỗi tạm", 500, "http.500");
      const c = convs.find((x) => x.id === conversationId)!;
      return {
        items: [...c.msgs].sort((a, b) => b.sentAt.localeCompare(a.sentAt)),
        nextCursor: null,
      };
    },
  );
  const provider: SocialProvider = {
    id: "fake",
    label: "Fake",
    support: { facebook: ["dm"] },
    listConversations: async () => ({
      items: [...convs]
        .sort((a, b) => lastOf(b).localeCompare(lastOf(a)))
        .map((c) => ({
          id: c.id,
          participantId: `p-${c.id}`,
          participantName: c.id,
          lastMessageAt: lastOf(c),
        })),
      nextCursor: null,
    }),
    listMessages,
  };
  return { provider, listMessages, failing };
}

let t: Awaited<ReturnType<typeof createTestDb>>;
let ws: string;
let account: { id: string; externalId: string; platform: "facebook" };
beforeEach(async () => {
  t = await createTestDb();
  const [w] = await t.db.insert(workspaces).values({ name: "A" }).returning();
  ws = w!.id;
  const [c] = await t.db
    .insert(providerConnections)
    .values({
      workspaceId: ws,
      provider: "fake",
      label: "c",
      credentialsEnc: "v1:x",
    })
    .returning();
  const [a] = await t.db
    .insert(socialAccounts)
    .values({
      connectionId: c!.id,
      platform: "facebook",
      externalId: "page1",
      displayName: "Trang",
    })
    .returning();
  account = { id: a!.id, externalId: "page1", platform: "facebook" };
});
afterEach(async () => {
  await t.client.close();
});

const sync = (p: SocialProvider) =>
  createConversationSync({
    db: t.db,
    errorCode: (e) => (e instanceof SocialApiError ? e.code : "internal"),
  }).syncAccount(ws, account, p);
const msgIds = async () =>
  (await t.db.select().from(messages)).map((x) => x.externalId).sort();

describe("AC-RM-17 — hội thoại cũ hơn từng lỗi vẫn được thử lại", () => {
  it("B (cũ hơn) lỗi lượt đầu, A (mới nhất) xong; lượt sau B được đọc dù A không có gì mới", async () => {
    const { provider, failing } = fakeProvider([
      { id: "B", msgs: [m("b1", 1)] },
      { id: "A", msgs: [m("a1", 5)] },
    ]);
    failing.add("B");
    const first = await sync(provider);
    expect(first.failed).toEqual([{ conversationId: "B", code: "http.500" }]);
    expect(await msgIds()).toEqual(["a1"]);

    failing.clear();
    const second = await sync(provider);
    expect(await msgIds()).toEqual(["a1", "b1"]);
    expect(second.failed).toEqual([]);
  });

  it("báo more=true khi còn hội thoại chưa đọc được, để tầng gọi biết phải chạy lại (coverage trung thực)", async () => {
    const { provider, failing } = fakeProvider([
      { id: "B", msgs: [m("b1", 1)] },
      { id: "A", msgs: [m("a1", 5)] },
    ]);
    failing.add("B");
    await sync(provider);
    failing.clear();
    // Lượt sau: không có gì mới ở A nhưng B còn nợ → không được kết luận "đã đủ".
    const second = await sync(provider);
    expect(second.more).toBe(false);
    expect(await msgIds()).toContain("b1");
  });

  it("không có hội thoại nợ thì vẫn dừng sớm ở hội thoại không có gì mới (không đọc lại hội thoại cũ)", async () => {
    const convs: Conv[] = [1, 2, 3].map((i) => ({
      id: `c${i}`,
      msgs: [m(`m${i}`, i)],
    }));
    const { provider, listMessages } = fakeProvider(convs);
    await sync(provider);
    listMessages.mockClear();
    convs[2]!.msgs.push(m("moi", 20));
    await sync(provider);
    expect(listMessages.mock.calls.map((c) => c[0].conversationId)).toEqual([
      "c3",
    ]);
  });

  it("hội thoại lỗi lượt đầu không có mốc đồng bộ → lượt sau vẫn được đọc từ đầu", async () => {
    const { provider, failing } = fakeProvider([
      { id: "B", msgs: [m("b1", 1)] },
      { id: "A", msgs: [m("a1", 5)] },
    ]);
    failing.add("B");
    await sync(provider);
    const rows = await t.db.select().from(conversations);
    expect(rows.find((r) => r.externalId === "B")!.syncedThrough).toBeNull();
  });
});
