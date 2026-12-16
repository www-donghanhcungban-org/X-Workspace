import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001: askAction tự kiểm lại bằng CÙNG schema với client, trước khi chạm dịch vụ hỏi đáp/mô hình.
const ask = vi.fn();
const requireWorkspace = vi.hoisted(() => vi.fn());
vi.mock("@/src/server/runtime", () => ({
  requireWorkspace,
  getContainer: () => ({ services: { answers: { ask } } }),
}));

const { askAction } = await import("@/app/app/[workspaceId]/search/actions");
const { QUESTION_MESSAGE } = await import("@/src/ai/limits");
const { AiDisabledError } = await import("@/src/ai/port");

const initial = {
  answer: null,
  message: null,
  error: false,
  citations: [],
  runs: 0,
};
function fd(entries: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

beforeEach(() => {
  ask.mockReset();
  requireWorkspace.mockReset().mockResolvedValue({
    user: { id: "u1", email: "a@example.com", name: "A" },
    workspace: { id: "ws-1", name: "WS" },
  });
});

describe("askAction", () => {
  it("không phải thành viên + dữ liệu sai → ném lỗi của requireWorkspace, không trả lỗi ô", async () => {
    requireWorkspace.mockRejectedValue(new Error("NEXT_NOT_FOUND"));
    await expect(
      askAction("ws-1", initial, fd({ question: "" })),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(ask).not.toHaveBeenCalled();
  });

  it("câu hỏi sai → lỗi ô question, runs tăng, KHÔNG chạm dịch vụ", async () => {
    for (const question of ["", "   ", "x".repeat(1001)]) {
      const r = await askAction("ws-1", initial, fd({ question }));
      expect(r.error).toBe(true);
      expect(r.runs).toBe(1);
      expect(r.answer).toBeNull();
      expect(r.citations).toEqual([]);
      expect(r.fieldErrors).toEqual({ question: QUESTION_MESSAGE });
    }
    expect(ask).not.toHaveBeenCalled();
  });

  it("thiếu hẳn khoá question (hoặc là tệp) coi như rỗng, không ném", async () => {
    const r = await askAction("ws-1", initial, fd({}));
    expect(r.fieldErrors?.question).toBe(QUESTION_MESSAGE);
    const file = new FormData();
    file.set("question", new Blob(["x"]), "q.txt");
    const r2 = await askAction("ws-1", initial, file);
    expect(r2.fieldErrors?.question).toBe(QUESTION_MESSAGE);
    expect(ask).not.toHaveBeenCalled();
  });

  it("trả lời được → dịch vụ nhận câu hỏi đã chuẩn hoá, trả câu trả lời và nguồn", async () => {
    const citations = [
      {
        n: 1,
        itemId: "i1",
        source: "document",
        externalId: "e1",
        snippet: "x",
      },
    ];
    ask.mockResolvedValue({ answered: true, answer: "Có", citations });
    const r = await askAction(
      "ws-1",
      { ...initial, runs: 2 },
      fd({ question: "  Còn hàng không?  " }),
    );
    expect(r).toEqual({
      answer: "Có",
      message: null,
      error: false,
      citations,
      runs: 3,
    });
    expect(ask).toHaveBeenCalledWith({
      actorId: "u1",
      workspaceId: "ws-1",
      question: "Còn hàng không?",
    });
  });

  it("dịch vụ từ chối trả lời → lời giải thích, không phải lỗi", async () => {
    ask.mockResolvedValue({
      answered: false,
      reason: "no_evidence",
      disclosureId: null,
    });
    const r = await askAction("ws-1", initial, fd({ question: "Hỏi gì đó" }));
    expect(r.error).toBe(false);
    expect(r.answer).toBeNull();
    expect(r.message).toBeTruthy();
    expect(r.fieldErrors).toBeUndefined();
  });

  it("AI tắt → lỗi chung bằng lời (không gắn ô nào); lỗi lạ được ném lại", async () => {
    ask.mockRejectedValueOnce(new AiDisabledError());
    const r = await askAction("ws-1", initial, fd({ question: "Hỏi gì đó" }));
    expect(r.error).toBe(true);
    expect(r.message).toContain("AI chưa được bật");
    expect(r.fieldErrors).toBeUndefined();
    ask.mockRejectedValueOnce(new Error("boom"));
    await expect(
      askAction("ws-1", initial, fd({ question: "Hỏi gì đó" })),
    ).rejects.toThrow("boom");
  });
});
