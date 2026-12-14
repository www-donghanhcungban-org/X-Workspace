import { describe, expect, it, vi } from "vitest";

import {
  proposeDraftAction,
  requestSendAction,
} from "@/app/app/[workspaceId]/conversations/actions";
import { FeatureDisabledError } from "@/src/modules/require-feature";

/**
 * Module `core.inbox` bị tắt giữa lúc trang dựng và lúc người duyệt bấm "Yêu cầu gửi": dịch vụ ném
 * `FeatureDisabledError`. Người dùng phải thấy lời nhắn, không phải trang lỗi (trước đây `describeActionError` ném lại).
 */
const live = vi.hoisted(() => ({ throws: undefined as unknown }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/src/server/runtime", () => ({
  requireWorkspace: async () => ({ user: { id: "u1" } }),
  getContainer: () => ({
    services: {
      actions: {
        requestSend: async () => {
          throw live.throws;
        },
      },
      aiDrafts: {
        proposeDraft: async () => {
          throw live.throws;
        },
      },
    },
  }),
}));

const prev = { message: null, error: false, runs: 0 };
const form = (() => {
  const f = new FormData();
  f.set("expectedDraftVersion", "1");
  f.set("expectedContextRevision", "a".repeat(64));
  f.set("idempotencyKey", "k1");
  return f;
})();

describe("requestSendAction khi module tắt", () => {
  it("FeatureDisabledError → lời nhắn lỗi, không ném", async () => {
    live.throws = new FeatureDisabledError();
    expect(await requestSendAction("w", "c", "d", prev, form)).toEqual({
      message: "Hộp thư chưa được bật cho workspace này.",
      error: true,
      runs: 1,
    });
  });

  it("lỗi lạ vẫn ném tiếp (không nuốt)", async () => {
    live.throws = new Error("boom");
    await expect(requestSendAction("w", "c", "d", prev, form)).rejects.toThrow(
      "boom",
    );
  });
});

describe("proposeDraftAction khi module tắt", () => {
  it("FeatureDisabledError → cùng lời nhắn với nút gửi, không ném", async () => {
    live.throws = new FeatureDisabledError();
    expect(await proposeDraftAction("w", "c", prev)).toEqual({
      message: "Hộp thư chưa được bật cho workspace này.",
      error: true,
      runs: 1,
    });
  });
});
