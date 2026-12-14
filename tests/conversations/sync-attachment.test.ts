import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createConversationSync } from "@/src/conversations/sync";
import {
  messages,
  providerConnections,
  socialAccounts,
  workspaces,
} from "@/src/db/schema";
import type { ProviderMessage, SocialProvider } from "@/src/providers/types";

import { createTestDb } from "../db/helpers";

// RM-04, AC-RM-19: đồng bộ phải lưu cờ "tin có tệp đính kèm" (không tải tệp) để giao diện không giả vờ đã đọc đủ.
const SENT = "2026-11-22T08:00:00.000Z";
const msg = (over: Partial<ProviderMessage>): ProviderMessage => ({
  id: "m1",
  identityWeak: false,
  providerMessageId: "uuid-m1",
  direction: "incoming",
  author: "Lan",
  text: "",
  sentAt: SENT,
  ...over,
});

const providerOf = (items: ProviderMessage[]): SocialProvider => ({
  id: "fake",
  label: "Fake",
  support: { facebook: ["dm"] },
  listConversations: vi.fn(async () => ({
    items: [
      {
        id: "c1",
        participantId: "p1",
        participantName: "Lan",
        lastMessageAt: SENT,
      },
    ],
    nextCursor: null,
  })),
  listMessages: vi.fn(async () => ({ items, nextCursor: null })),
});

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

const run = (p: SocialProvider) =>
  createConversationSync({ db: t.db, errorCode: () => "internal" }).syncAccount(
    ws,
    account,
    p,
  );
const stored = async () =>
  (await t.db.select().from(messages)).map((x) => [
    x.externalId,
    x.text,
    x.attachmentType,
  ]);

describe("đồng bộ giữ cờ tệp đính kèm", () => {
  it("lưu attachmentType cho tin có tệp (kể cả không chữ); tin thường là null", async () => {
    await run(
      providerOf([
        msg({ id: "m1", attachmentType: "image" }),
        msg({
          id: "m2",
          providerMessageId: "uuid-m2",
          text: "Còn hàng?",
          sentAt: "2026-11-22T07:59:00.000Z",
        }),
      ]),
    );
    expect((await stored()).sort()).toEqual([
      ["m1", "", "image"],
      ["m2", "Còn hàng?", null],
    ]);
  });

  it("giá trị rỗng/khoảng trắng → null; giá trị dài bị cắt 64 ký tự", async () => {
    await run(
      providerOf([
        msg({ id: "m1", attachmentType: "   " }),
        msg({
          id: "m2",
          providerMessageId: "uuid-m2",
          attachmentType: "x".repeat(200),
          sentAt: "2026-11-22T07:59:00.000Z",
        }),
      ]),
    );
    const rows = new Map((await stored()).map(([id, , a]) => [id, a]));
    expect(rows.get("m1")).toBeNull();
    expect(rows.get("m2")).toBe("x".repeat(64));
  });
});
