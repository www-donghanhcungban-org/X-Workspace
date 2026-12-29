import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createActionService } from "@/src/actions/ledger";
import { actionLedger, drafts } from "@/src/db/schema";
import { ValidationError, type ProviderMessage } from "@/src/providers/types";

import { type Env, NOW, setup } from "./helpers";

// RM-05 (nghi ngờ từ review #136): xác nhận hành động và đóng nháp phải là MỘT bước. Nếu ghi `confirmed` xong mà đóng nháp
// lỗi thì nháp còn mở dù tin đã đi → giao diện hiện lại nút gửi và người có thể gửi trùng.
let e: Env;
beforeEach(async () => {
  e = await setup();
});
afterEach(async () => {
  await e.t.client.close();
});

const MIN = 60_000;
const M = () => ({ actorId: "member", workspaceId: e.ws });

async function row(id: string) {
  const [r] = await e.t.db
    .select()
    .from(actionLedger)
    .where(eq(actionLedger.id, id));
  return r!;
}
async function draftStatus(id: string) {
  const [d] = await e.t.db.select().from(drafts).where(eq(drafts.id, id));
  return d!.status;
}

/** Bọc CSDL (cả giao dịch) để mọi `update` lên bảng `drafts` ném lỗi khi `armed.on`. */
function faulty(armed: { on: boolean; error?: Error }) {
  const wrap = <T extends object>(target: T): T =>
    new Proxy(target, {
      get(t, prop, recv) {
        const v: unknown = Reflect.get(t, prop, recv);
        if (typeof v !== "function") return v;
        if (prop === "update")
          return (table: unknown) => {
            if (armed.on && table === drafts)
              throw (
                armed.error ?? new Error("Connection terminated unexpectedly")
              );
            return Reflect.apply(v, t, [table]);
          };
        if (prop === "transaction")
          return (cb: (tx: unknown) => unknown, ...rest: unknown[]) =>
            Reflect.apply(v, t, [(tx: object) => cb(wrap(tx)), ...rest]);
        return v.bind(t);
      },
    });
  return createActionService({
    db: wrap(e.t.db),
    box: e.box,
    resolveProvider: () => e.state.provider,
    live: () => e.state.live,
    now: () => e.state.now,
  });
}

async function queued(text = "Dạ còn ạ") {
  const draftId = await e.draft(text);
  const a = await e.actions.requestSend({
    expectedContextRevision: await e.rev(),
    expectedDraftVersion: 1,
    ...M(),
    draftId,
    idempotencyKey: `k-${text}`,
  });
  return { a, draftId };
}

describe("xác nhận hành động và đóng nháp là một bước", () => {
  it("đóng nháp lỗi sau khi tin đã đi → KHÔNG có hành động confirmed mà nháp còn mở; chuyển send_unknown, rồi đối soát hoàn tất", async () => {
    const armed = { on: true };
    const svc = faulty(armed);
    const { a, draftId } = await queued();

    expect(await svc.dispatch({ actionId: a.id })).toEqual({
      status: "send_unknown",
    });
    expect(e.send).toHaveBeenCalledTimes(1);
    // Trạng thái nhất quán: hoặc (confirmed + nháp sent) hoặc (send_unknown + nháp open); không bao giờ (confirmed + open).
    expect((await row(a.id)).state).toBe("send_unknown");
    expect(await draftStatus(draftId)).toBe("open");
    // Bằng chứng "nhà cung cấp đã nhận" không bị vứt: mã tin được giữ, kèm mã lỗi riêng.
    expect(await row(a.id)).toMatchObject({
      errorCode: "confirm_write_failed",
      providerMessageIds: ["sapi-1"],
    });

    // Đối soát thấy tin đã đi → xác nhận và đóng nháp cùng lúc; không gửi lại.
    armed.on = false;
    const found: ProviderMessage = {
      id: "mid-found",
      identityWeak: false,
      providerMessageId: "u",
      direction: "outgoing",
      author: "Shop",
      text: "Dạ còn ạ",
      sentAt: new Date(NOW.getTime() + 1_000).toISOString(),
    };
    e.list.mockResolvedValue({ items: [found], nextCursor: null });
    e.state.now = new Date(NOW.getTime() + 5 * MIN);
    expect(await svc.reconcile({ actionId: a.id })).toEqual({
      status: "confirmed",
    });
    expect((await row(a.id)).state).toBe("confirmed");
    expect(await draftStatus(draftId)).toBe("sent");
    expect(e.send).toHaveBeenCalledTimes(1);
  });

  /** Hành động `send_unknown` với nháp còn mở: gửi xong nhưng bước ghi kết quả lỗi. */
  async function unknown() {
    const armed = { on: true };
    const svc = faulty(armed);
    const { a, draftId } = await queued();
    expect(await svc.dispatch({ actionId: a.id })).toEqual({
      status: "send_unknown",
    });
    return { armed, svc, a, draftId };
  }

  it("đối soát tìm thấy tin nhưng đóng nháp lỗi → vẫn send_unknown và nháp mở (không nửa vời)", async () => {
    const { svc, a, draftId } = await unknown(); // lỗi vẫn bật
    e.list.mockResolvedValue({
      items: [
        {
          id: "mid-found",
          identityWeak: false,
          providerMessageId: "u",
          direction: "outgoing",
          author: "Shop",
          text: "Dạ còn ạ",
          sentAt: new Date(NOW.getTime() + 1_000).toISOString(),
        },
      ],
      nextCursor: null,
    });
    e.state.now = new Date(NOW.getTime() + 5 * MIN);
    await svc.reconcile({ actionId: a.id });
    expect((await row(a.id)).state).toBe("send_unknown");
    expect(await draftStatus(draftId)).toBe("open");
  });

  it("người xác nhận tay 'đã gửi' nhưng đóng nháp lỗi → ném lỗi, hành động vẫn send_unknown và nháp mở", async () => {
    const { svc, a, draftId } = await unknown();
    await expect(
      svc.resolveUnknown({
        actorId: "admin",
        workspaceId: e.ws,
        actionId: a.id,
        outcome: "sent",
      }),
    ).rejects.toThrow(/Connection terminated/);
    expect((await row(a.id)).state).toBe("send_unknown");
    expect(await draftStatus(draftId)).toBe("open");
  });

  it("AUD-CODE-016 lỗi xác thực khi đóng nháp sau biên nhận không phải từ chối gửi", async () => {
    const svc = faulty({ on: true, error: new ValidationError("ghi nháp") });
    const { a } = await queued();
    expect(await svc.dispatch({ actionId: a.id })).toEqual({
      status: "send_unknown",
    });
    expect(await row(a.id)).toMatchObject({
      state: "send_unknown",
      errorCode: "confirm_write_failed",
      providerMessageIds: ["sapi-1"],
    });
    expect(e.send).toHaveBeenCalledTimes(1);
  });

  it("AUD-CODE-017 đua với recoverStuck: dòng bị gỡ sang send_unknown lúc đang gửi, rồi nhà cung cấp trả lời → giữ send_unknown, lưu mã tin, ĐÓNG nháp", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    e.send.mockImplementationOnce(async () => {
      await gate;
      return { messageIds: ["sapi-1"] };
    });
    const { a, draftId } = await queued();
    const running = e.actions.dispatchDue({ limit: 1 });
    await vi.waitFor(() => expect(e.send).toHaveBeenCalledTimes(1));
    e.state.now = new Date(NOW.getTime() + 10 * MIN);
    expect(await e.actions.recoverStuck({ olderThanMs: 10 * MIN })).toBe(1);
    expect((await row(a.id)).state).toBe("send_unknown");
    release();
    expect(await running).toMatchObject({ sent: 0, send_unknown: 1 });
    expect(await row(a.id)).toMatchObject({
      state: "send_unknown",
      errorCode: null,
      providerMessageIds: ["sapi-1"],
    });
    // Nháp đóng: không còn nút gửi, người không thể chọn "chưa gửi" rồi gửi trùng.
    expect(await draftStatus(draftId)).toBe("sent");
    // Kịch bản gửi trùng: người quản trị chọn "chưa gửi" (sai) rồi yêu cầu gửi lại cùng nháp → phải bị từ chối vì nháp đã đóng.
    await expect(
      e.actions.resolveUnknown({
        actorId: "admin",
        workspaceId: e.ws,
        actionId: a.id,
        outcome: "not_sent",
      }),
    ).rejects.toMatchObject({ reason: "unknown_not_sent_unproven" });
    await expect(
      e.actions.requestSend({
        expectedContextRevision: await e.rev(),
        expectedDraftVersion: 1,
        ...M(),
        draftId,
        idempotencyKey: "k-again",
      }),
    ).rejects.toMatchObject({ reason: "draft_closed" });
    expect(e.send).toHaveBeenCalledTimes(1);
  });

  it("nhà cung cấp trả lời muộn SAU khi đối soát đã xác nhận: giữ cả mã lịch sử và mã trả muộn", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    e.send.mockImplementationOnce(async () => {
      await gate;
      return { messageIds: ["late"] };
    });
    const { a, draftId } = await queued();
    const running = e.actions.dispatch({ actionId: a.id });
    await vi.waitFor(() => expect(e.send).toHaveBeenCalledTimes(1));
    e.state.now = new Date(NOW.getTime() + 10 * MIN);
    expect(await e.actions.recoverStuck({ olderThanMs: 10 * MIN })).toBe(1);
    // Đối soát thấy tin và xác nhận với mã tin của nó.
    e.list.mockResolvedValue({
      items: [
        {
          id: "mid-found",
          identityWeak: false,
          providerMessageId: "u",
          direction: "outgoing",
          author: "Shop",
          text: "Dạ còn ạ",
          sentAt: new Date(NOW.getTime() + 1_000).toISOString(),
        },
      ],
      nextCursor: null,
    });
    e.state.now = new Date(NOW.getTime() + 15 * MIN);
    expect(await e.actions.reconcile({ actionId: a.id })).toEqual({
      status: "confirmed",
    });
    release(); // lời gọi gửi ban đầu mới trả lời
    expect(await running).toEqual({ status: "sent" });
    expect(await row(a.id)).toMatchObject({
      state: "confirmed",
      providerMessageIds: ["mid-found", "late"],
    });
    expect(await draftStatus(draftId)).toBe("sent");
  });

  it("đường bình thường: confirmed và nháp sent cùng lúc", async () => {
    const svc = faulty({ on: false });
    const { a, draftId } = await queued();
    expect(await svc.dispatch({ actionId: a.id })).toEqual({ status: "sent" });
    expect((await row(a.id)).state).toBe("confirmed");
    expect(await draftStatus(draftId)).toBe("sent");
  });
});
