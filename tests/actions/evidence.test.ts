import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { EVIDENCE_LABEL, unknownReceiptLabel } from "@/src/actions/labels";
import { SocialApiError } from "@/src/providers/socialapi";
import type { ProviderMessage } from "@/src/providers/types";

import { type Env, NOW, setup } from "./helpers";

// AC-RM-16 (docs/work/2026-12-06-reliable-messaging-agent): UI chỉ hiện đúng mức bằng chứng có thật. Nhà cung cấp chỉ
// báo "nhận lệnh gửi" thì không được nói như đã giao hay đã đọc.
let e: Env;
beforeEach(async () => {
  e = await setup();
});
afterEach(async () => {
  await e.t.client.close();
});

const M = () => ({ actorId: "member", workspaceId: e.ws });
const get = (id: string) => e.actions.get({ ...M(), actionId: id });

async function request(text = "Dạ còn ạ") {
  const draftId = await e.draft(text);
  return e.actions.requestSend({
    expectedContextRevision: await e.rev(),
    expectedDraftVersion: 1,
    ...M(),
    draftId,
    idempotencyKey: `k-${crypto.randomUUID()}`,
  });
}
async function unknown() {
  e.send.mockRejectedValueOnce(new SocialApiError("x", 0, "client.timeout"));
  const a = await request();
  await e.actions.dispatch({ actionId: a.id });
  return a;
}
const sentLater = (): ProviderMessage => ({
  id: "mid-found",
  identityWeak: false,
  providerMessageId: "u",
  direction: "outgoing",
  author: "Shop",
  text: "Dạ còn ạ",
  sentAt: new Date(NOW.getTime() + 5_000).toISOString(),
});

describe("mức bằng chứng của action confirmed", () => {
  it("phản hồi của lệnh gửi báo nhận → provider_accepted (chưa có giao/đọc)", async () => {
    const a = await request();
    await e.actions.dispatch({ actionId: a.id });
    expect(await get(a.id)).toMatchObject({
      state: "confirmed",
      evidence: "provider_accepted",
    });
  });

  it("đối soát thấy tin trong lịch sử → found_in_history", async () => {
    const a = await unknown();
    e.list.mockResolvedValue({ items: [sentLater()], nextCursor: null });
    await e.actions.reconcile({ actionId: a.id });
    expect(await get(a.id)).toMatchObject({
      state: "confirmed",
      evidence: "found_in_history",
    });
  });

  it("quản trị viên xác nhận tay → manual", async () => {
    const a = await unknown();
    const r = await e.actions.resolveUnknown({
      actorId: "admin",
      workspaceId: e.ws,
      actionId: a.id,
      outcome: "sent",
    });
    expect(r).toMatchObject({ state: "confirmed", evidence: "manual" });
  });

  it("mọi trạng thái khác confirmed không có mức bằng chứng (tránh nói đã gửi khi chưa)", async () => {
    const queued = await request("Tin đang chờ");
    expect((await get(queued.id)).evidence).toBeNull();

    const u = await unknown();
    expect(await get(u.id)).toMatchObject({
      state: "send_unknown",
      evidence: null,
    });
    await expect(
      e.actions.resolveUnknown({
        actorId: "admin",
        workspaceId: e.ws,
        actionId: u.id,
        outcome: "not_sent",
      }),
    ).rejects.toMatchObject({ reason: "unknown_not_sent_unproven" });
    expect(await get(u.id)).toMatchObject({
      state: "send_unknown",
      evidence: null,
    });
  });

  it("nhãn provider_accepted nói rõ chưa có xác nhận giao/đọc; không nhãn nào khẳng định đã giao hay đã đọc", () => {
    expect(EVIDENCE_LABEL.provider_accepted).toMatch(
      /chưa có xác nhận đã giao hay đã đọc/,
    );
    for (const label of Object.values(EVIDENCE_LABEL)) {
      expect(label).not.toMatch(/^Đã (giao|đọc)/);
    }
  });
});

it("AUD-CODE-015 thông báo mã tin không phải xác nhận đã gửi và không lộ mã", () => {
  expect(unknownReceiptLabel([])).toBeNull();
  expect(unknownReceiptLabel(["  "])).toBeNull();
  const label = unknownReceiptLabel(["", "remote-private"]);
  expect(label).toContain("đã trả mã tin");
  expect(label).toContain("chưa xác nhận");
  expect(label).not.toContain("remote-private");
});
