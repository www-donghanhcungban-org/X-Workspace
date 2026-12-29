import { createRetentionService } from "@/src/retention/service";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createConversationSync } from "@/src/conversations/sync";
import {
  conversations,
  inboxItems,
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

describe("AUD-CODE-074 phân trang danh sách", () => {
  function sixPages(status = 400, code = "invalid_cursor") {
    const { provider } = fakeProvider(
      Array.from({ length: 6 }, (_, i) => ({
        id: String(i),
        msgs: [m("m" + i, 6 - i)],
      })),
    );
    const all = provider.listConversations!;
    const cursors: (string | undefined)[] = [];
    let expired = false;
    provider.listConversations = async (q) => {
      cursors.push(q.cursor);
      if (expired && q.cursor === "5") {
        throw new SocialApiError("hết hạn", status, code);
      }
      const i = q.cursor === "fresh" ? 5 : Number(q.cursor ?? 0);
      return {
        items: [(await all(q)).items[i]!],
        nextCursor:
          i === 5 ? null : expired && i === 4 ? "fresh" : String(i + 1),
      };
    };
    return {
      provider,
      cursors,
      expire: () => {
        expired = true;
      },
    };
  }

  it("khởi động lại sau trang 5, vẫn đọc đầu danh sách và lấy trang 6 đúng tài khoản", async () => {
    const { provider, cursors } = sixPages();
    expect((await sync(provider)).more).toBe(true);
    expect(cursors).toEqual([undefined, "1", "2", "3", "4"]);
    const [first] = await t.db.select().from(socialAccounts);
    const [other] = await t.db
      .insert(socialAccounts)
      .values({
        connectionId: first!.connectionId,
        platform: "facebook",
        externalId: "page2",
        displayName: "B",
      })
      .returning();
    const second = sixPages();
    await createConversationSync({
      db: t.db,
      errorCode: () => "internal",
    }).syncAccount(
      ws,
      { ...account, id: other!.id, externalId: "page2" },
      second.provider,
    );
    expect(second.cursors).toEqual([undefined, "1", "2", "3", "4"]);
    expect((await sync(provider)).more).toBe(false);
    expect(cursors.slice(5)).toEqual([undefined, "5"]);
    expect((await msgIds()).filter((x) => x === "m5")).toHaveLength(1);
    await sync(provider);
    expect(await msgIds()).toHaveLength(11);
  });

  it.each([
    [400, "invalid_cursor"],
    [410, "pagination.cursor_expired"],
    [410, "unknown"],
    [400, "pagination.invalid_cursor"],
  ] as const)(
    "AUD-CODE-081 quét lại khi cursor cũ luôn trả %i %s",
    async (status, code) => {
      const { provider, expire, cursors } = sixPages(status, code);
      await sync(provider);
      expire();
      await expect(sync(provider)).rejects.toThrow("hết hạn");
      await sync(provider);
      await sync(provider);
      expect(cursors.slice(-2)).toEqual([undefined, "fresh"]);
      expect(await msgIds()).toEqual(["m0", "m1", "m2", "m3", "m4", "m5"]);
    },
  );

  it("410 của worker chậm không xóa mốc worker khác vừa lưu", async () => {
    const slow = sixPages(410, "pagination.cursor_expired");
    await sync(slow.provider);
    slow.expire();
    const list = slow.provider.listConversations!;
    const fast = sixPages();
    fast.provider.listConversations = async ({ cursor }) => ({
      items: [],
      nextCursor: cursor ? String(Number(cursor) + 1) : "1",
    });
    slow.provider.listConversations = async (query) => {
      if (query.cursor === "5") {
        expect((await sync(fast.provider)).more).toBe(true);
      }
      return list(query);
    };
    await expect(sync(slow.provider)).rejects.toThrow("hết hạn");
    const resumed = sixPages();
    resumed.provider.listConversations = async ({ cursor }) => {
      resumed.cursors.push(cursor);
      return { items: [], nextCursor: cursor ? null : "1" };
    };
    await sync(resumed.provider);
    expect(resumed.cursors).toEqual([undefined, "9"]);
  });

  it("AUD-CODE-081 lỗi tạm thời giữ nguyên mốc", async () => {
    const { provider, expire } = sixPages(503, "http.503");
    await sync(provider);
    expire();
    await expect(sync(provider)).rejects.toThrow("hết hạn");
    const [row] = await t.db.select().from(socialAccounts);
    expect(row!.conversationCursor).toBe("5");
  });
});

describe("AUD-CODE-082 hạn lưu khi quét tiếp", () => {
  it("không nhập lại hội thoại đã dọn và tin quá hạn trong hội thoại còn mới", async () => {
    const now = new Date(T0 + 86_400_000);
    await t.db.update(workspaces).set({ inboxRetentionDays: 1 });
    const older = { id: "B", msgs: [m("old", -1)] };
    const recent = { id: "A", msgs: [m("new", 1), m("boundary", 0)] };
    const { provider } = fakeProvider([recent, older]);
    const run = () =>
      createConversationSync({
        db: t.db,
        errorCode: () => "error",
        now: () => now,
      }).syncAccount(ws, account, provider);
    await t.db.update(workspaces).set({ retainInboxForever: true });
    await run();
    expect(await msgIds()).toEqual(["boundary", "new", "old"]);
    await t.db.update(workspaces).set({ retainInboxForever: false });
    const purged = await createRetentionService({ db: t.db }).purgeExpired({
      now,
    });
    expect(purged).toMatchObject({
      messages: 1,
      conversations: 1,
      inboxItems: 1,
    });
    await run();
    expect(await msgIds()).toEqual(["boundary", "new"]);
    expect(await t.db.select().from(conversations)).toHaveLength(1);
    recent.msgs.push(m("newer", 2), m("stale", -5));
    await t.db.update(conversations).set({ backfillCursor: "history" });
    await run();
    expect(await msgIds()).toEqual(["boundary", "new", "newer"]);
    expect(await t.db.select().from(inboxItems)).toHaveLength(1);
  });
});
