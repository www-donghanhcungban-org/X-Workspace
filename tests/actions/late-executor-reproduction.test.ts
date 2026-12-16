import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { NOW, setup, type Env } from "./helpers";

let e: Env;
beforeEach(async () => {
  e = await setup();
});
afterEach(async () => {
  await e.t.client.close();
});

it("không mở đường gửi lại khi executor cũ còn có thể gửi muộn", async () => {
  let release!: () => void;
  const pause = new Promise<void>((resolve) => {
    release = resolve;
  });
  const delivered: string[] = [];
  e.send.mockImplementationOnce(async () => {
    await pause;
    delivered.push("old");
    return { messageIds: ["old"] };
  });
  const draftId = await e.draft();
  const request = {
    actorId: "member",
    workspaceId: e.ws,
    draftId,
    expectedDraftVersion: 1,
  };
  const first = await e.actions.requestSend({
    ...request,
    expectedContextRevision: await e.rev(),
    idempotencyKey: "old",
  });
  const oldDispatch = e.actions.dispatch({ actionId: first.id });
  await vi.waitFor(() => expect(e.send).toHaveBeenCalledTimes(1));
  e.state.now = new Date(NOW.getTime() + 10 * 60_000);
  expect(await e.actions.recoverStuck({ olderThanMs: 10 * 60_000 })).toBe(1);
  await expect(
    e.actions.resolveUnknown({
      actorId: "owner",
      workspaceId: e.ws,
      actionId: first.id,
      outcome: "not_sent",
    }),
  ).rejects.toMatchObject({ reason: "unknown_not_sent_unproven" });
  await expect(
    e.actions.requestSend({
      ...request,
      expectedContextRevision: await e.rev(),
      idempotencyKey: "new",
    }),
  ).rejects.toMatchObject({ reason: "idempotency_conflict" });
  release();
  await oldDispatch;
  expect(delivered).toEqual(["old"]);
  expect(e.send).toHaveBeenCalledTimes(1);
});
