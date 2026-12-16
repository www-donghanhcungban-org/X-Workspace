import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SocialApiError } from "@/src/providers/socialapi";
import type { ProviderMessage } from "@/src/providers/types";

import { type Env, NOW, setup } from "./helpers";

// AC-RM-15 (docs/work/2026-12-06-reliable-messaging-agent): không thấy tin trong dữ liệu nguồn còn thiếu → giữ unknown
// và nói thật là mới đọc một phần; không suy ra "chưa gửi" để mở đường gửi lại.
let e: Env;
beforeEach(async () => {
  e = await setup();
});
afterEach(async () => {
  await e.t.client.close();
});

const M = () => ({ actorId: "member", workspaceId: e.ws });
const msg = (
  text: string,
  afterMs: number,
  id: string,
  direction: "incoming" | "outgoing" = "outgoing",
): ProviderMessage => ({
  id,
  identityWeak: false,
  providerMessageId: "u",
  direction,
  author: "Shop",
  text,
  sentAt: new Date(NOW.getTime() + afterMs).toISOString(),
});
const page = (items: ProviderMessage[], nextCursor: string | null) => ({
  items,
  nextCursor,
});
// Một trang toàn tin KHÁCH đến, sau lúc gửi: không khớp và chưa chạm mốc thời gian gửi.
const noise = (n: number) => [
  msg("khách hỏi", 1_000 * n, `n-${n}`, "incoming"),
];

async function unknown(text = "Dạ còn ạ") {
  e.send.mockRejectedValueOnce(new SocialApiError("x", 0, "client.timeout"));
  const draftId = await e.draft(text);
  const a = await e.actions.requestSend({
    expectedContextRevision: await e.rev(),
    expectedDraftVersion: 1,
    ...M(),
    draftId,
    idempotencyKey: `k-${crypto.randomUUID()}`,
  });
  await e.actions.dispatch({ actionId: a.id });
  return a;
}
const get = (id: string) => e.actions.get({ ...M(), actionId: id });

describe("đối soát khi dữ liệu nguồn còn thiếu", () => {
  it("hết 3 trang mà còn trang sau, không thấy tin → incomplete, giữ send_unknown, không gửi lại", async () => {
    const a = await unknown();
    e.list
      .mockResolvedValueOnce(page(noise(1), "c1"))
      .mockResolvedValueOnce(page(noise(2), "c2"))
      .mockResolvedValueOnce(page(noise(3), "c3"));
    expect(await e.actions.reconcile({ actionId: a.id })).toEqual({
      status: "not_found",
    });
    expect(e.list).toHaveBeenCalledTimes(3);
    expect(await get(a.id)).toMatchObject({
      state: "send_unknown",
      providerMessageIds: [],
      reconcileResult: "incomplete",
    });
    expect(e.send).toHaveBeenCalledTimes(1);
  });

  it("quét tới tin cũ hơn lúc gửi → not_found (đã xem đủ cửa sổ), vẫn giữ send_unknown", async () => {
    const a = await unknown();
    e.list
      .mockResolvedValueOnce(page(noise(1), "c1"))
      .mockResolvedValueOnce(
        page([msg("tin cũ", -10 * 60_000, "old", "incoming")], "c2"),
      );
    await e.actions.reconcile({ actionId: a.id });
    expect(await get(a.id)).toMatchObject({
      state: "send_unknown",
      reconcileResult: "not_found",
    });
  });

  it("danh sách hết (không còn trang sau) trước 3 trang → not_found, không phải incomplete", async () => {
    const a = await unknown();
    e.list
      .mockResolvedValueOnce(page(noise(1), "c1"))
      .mockResolvedValueOnce(page(noise(2), null));
    await e.actions.reconcile({ actionId: a.id });
    expect(e.list).toHaveBeenCalledTimes(2);
    expect(await get(a.id)).toMatchObject({ reconcileResult: "not_found" });
  });

  it("tin khớp nằm ở trang thứ ba dù còn trang sau → vẫn xác nhận", async () => {
    const a = await unknown();
    e.list
      .mockResolvedValueOnce(page(noise(1), "c1"))
      .mockResolvedValueOnce(page(noise(2), "c2"))
      .mockResolvedValueOnce(page([msg("Dạ còn ạ", 5_000, "m-3")], "c3"));
    expect(await e.actions.reconcile({ actionId: a.id })).toEqual({
      status: "confirmed",
    });
    expect(await get(a.id)).toMatchObject({
      state: "confirmed",
      providerMessageIds: ["m-3"],
      reconcileResult: "found",
    });
  });

  it("lượt sau đọc đủ và thấy tin → từ incomplete chuyển được sang confirmed", async () => {
    const a = await unknown();
    e.list
      .mockResolvedValueOnce(page(noise(1), "c1"))
      .mockResolvedValueOnce(page(noise(2), "c2"))
      .mockResolvedValueOnce(page(noise(3), "c3"));
    await e.actions.reconcile({ actionId: a.id });
    e.list.mockResolvedValueOnce(
      page([msg("Dạ còn ạ", 5_000, "m-late")], null),
    );
    expect(await e.actions.reconcile({ actionId: a.id })).toEqual({
      status: "confirmed",
    });
    expect(e.send).toHaveBeenCalledTimes(1);
  });
});
