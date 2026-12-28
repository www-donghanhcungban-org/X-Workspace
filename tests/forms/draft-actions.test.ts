import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001: saveDraftAction tự kiểm lại bằng CÙNG schema với client, trước khi chạm dịch vụ nháp.
const create = vi.fn();
const edit = vi.fn();
const requireWorkspace = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/src/server/runtime", () => ({
  requireWorkspace,
  getContainer: () => ({ services: { drafts: { create, edit } } }),
}));

const { saveDraftAction } =
  await import("@/app/app/[workspaceId]/conversations/actions");
const { ConflictError } = await import("@/src/auth/errors");
const { DRAFT_TEXT_MESSAGE } = await import("@/src/actions/limits");

const initial = { message: null, error: false, runs: 0 };
function fd(entries: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

beforeEach(() => {
  for (const m of [create, edit])
    m.mockReset().mockImplementation(
      async (input: { text: string; baseVersion?: number }) => ({
        id: "d1",
        conversationId: "cv1",
        currentVersion: (input.baseVersion ?? 0) + 1,
        text: input.text,
        source: "human",
        status: "open",
      }),
    );
  requireWorkspace.mockReset().mockResolvedValue({
    user: { id: "u1", email: "a@example.com", name: "A" },
    workspace: { id: "ws-1", name: "WS" },
  });
});

describe("saveDraftAction", () => {
  it("không phải thành viên + dữ liệu sai → ném lỗi của requireWorkspace, không trả lỗi ô", async () => {
    requireWorkspace.mockRejectedValue(new Error("NEXT_NOT_FOUND"));
    await expect(
      saveDraftAction("ws-1", "cv1", initial, fd({ text: "" })),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(create).not.toHaveBeenCalled();
  });

  it("nội dung sai → lỗi ô text, runs tăng, KHÔNG chạm dịch vụ", async () => {
    for (const text of ["", "   ", "x".repeat(4001)]) {
      const r = await saveDraftAction("ws-1", "cv1", initial, fd({ text }));
      expect(r.error).toBe(true);
      expect(r.runs).toBe(1);
      expect(r.fieldErrors).toEqual({ text: DRAFT_TEXT_MESSAGE });
    }
    expect(create).not.toHaveBeenCalled();
    expect(edit).not.toHaveBeenCalled();
  });

  it("thiếu hẳn khoá text trong FormData coi như rỗng (không ném)", async () => {
    const r = await saveDraftAction("ws-1", "cv1", initial, fd({}));
    expect(r.fieldErrors?.text).toBe(DRAFT_TEXT_MESSAGE);
  });

  it("chưa có nháp → tạo, dịch vụ nhận nội dung đã chuẩn hoá", async () => {
    const r = await saveDraftAction(
      "ws-1",
      "cv1",
      initial,
      fd({ draftId: "", baseVersion: "0", text: "  Dạ còn hàng  " }),
    );
    expect(r).toEqual({
      message: "Đã lưu nháp.",
      error: false,
      runs: 1,
      saved: {
        id: "d1",
        currentVersion: 1,
        text: "Dạ còn hàng",
        source: "human",
        idempotencyKey: expect.any(String),
      },
    });
    expect(create).toHaveBeenCalledWith({
      actorId: "u1",
      workspaceId: "ws-1",
      conversationId: "cv1",
      text: "Dạ còn hàng",
    });
    expect(edit).not.toHaveBeenCalled();
  });

  it("giữ mã khi lưu lại sau mất phản hồi, không nhận cờ thử lại từ ô ẩn", async () => {
    const data = fd({ creationId: "new-id", text: "Bản sửa", retry: "true" });
    await saveDraftAction("ws-1", "cv1", initial, data);
    await saveDraftAction(
      "ws-1",
      "cv1",
      { error: true, message: "Mất kết nối", runs: 1 },
      data,
    );
    for (const [i, retry] of [false, true].entries())
      expect(create).toHaveBeenNthCalledWith(i + 1, {
        actorId: "u1",
        workspaceId: "ws-1",
        conversationId: "cv1",
        text: "Bản sửa",
        creationId: "new-id",
        retry,
      });
  });

  it("nháp nhiều dòng sát trần: CRLF của multipart không làm vượt trần (đếm theo LF như client)", async () => {
    // 1999 dòng "a" + LF + "a" = 3999 ký tự theo LF; theo CRLF là 5998 > 4000.
    const lf = "a\n".repeat(1999) + "a";
    const crlf = lf.replace(/\n/g, "\r\n");
    expect(lf.length).toBeLessThanOrEqual(4000);
    expect(crlf.length).toBeGreaterThan(4000);
    const r = await saveDraftAction(
      "ws-1",
      "cv1",
      initial,
      fd({ draftId: "", baseVersion: "0", text: crlf }),
    );
    expect(r.error).toBe(false);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ text: lf }));
  });

  it("nháp vượt trần THEO LF vẫn bị từ chối dù có CRLF", async () => {
    const crlf = ("a\n".repeat(2001) + "a").replace(/\n/g, "\r\n");
    const r = await saveDraftAction(
      "ws-1",
      "cv1",
      initial,
      fd({ draftId: "", baseVersion: "0", text: crlf }),
    );
    expect(r.error).toBe(true);
    expect(r.fieldErrors).toEqual({ text: DRAFT_TEXT_MESSAGE });
    expect(create).not.toHaveBeenCalled();
  });

  it("đã có nháp → sửa theo phiên bản đang xem", async () => {
    const r = await saveDraftAction(
      "ws-1",
      "cv1",
      initial,
      fd({ draftId: "d1", baseVersion: "3", text: "Bản mới" }),
    );
    expect(r.message).toBe("Đã lưu phiên bản mới của nháp.");
    expect(r.saved).toEqual({
      id: "d1",
      currentVersion: 4,
      text: "Bản mới",
      source: "human",
      idempotencyKey: expect.any(String),
    });
    expect(edit).toHaveBeenCalledWith({
      actorId: "u1",
      workspaceId: "ws-1",
      draftId: "d1",
      expectedConversationId: "cv1",
      baseVersion: 3,
      text: "Bản mới",
    });
  });

  it("xung đột phiên bản là lỗi chung (không gắn nhầm vào ô), lỗi lạ được ném tiếp", async () => {
    edit.mockRejectedValue(new ConflictError("version_conflict", "x"));
    const r = await saveDraftAction(
      "ws-1",
      "cv1",
      initial,
      fd({ draftId: "d1", baseVersion: "1", text: "Bản mới" }),
    );
    expect(r.error).toBe(true);
    expect(r.message).toContain("Nháp vừa được người khác sửa");
    expect(r.fieldErrors).toBeUndefined();
    edit.mockRejectedValue(new Error("db down"));
    await expect(
      saveDraftAction(
        "ws-1",
        "cv1",
        initial,
        fd({ draftId: "d1", baseVersion: "1", text: "Bản mới" }),
      ),
    ).rejects.toThrow("db down");
  });
});
