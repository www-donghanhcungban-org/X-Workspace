import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001: ba server action ở trang dự án tự kiểm lại bằng CÙNG schema với client, trước khi chạm dịch vụ.
const addAlias = vi.fn();
const removeAlias = vi.fn();
const recordDecision = vi.fn();
const requireWorkspace = vi.hoisted(() => vi.fn());
const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/src/server/runtime", () => ({
  requireWorkspace,
  getContainer: () => ({
    services: { knowledge: { addAlias, removeAlias, recordDecision } },
  }),
}));

const { addAliasAction, removeAliasAction, recordDecisionAction } =
  await import("@/app/app/[workspaceId]/projects/[projectId]/actions");
const { ConflictError, NotFoundError } = await import("@/src/auth/errors");

const initial = { message: null, error: false, runs: 0 };
function fd(entries: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

beforeEach(() => {
  revalidatePath.mockClear();
  for (const m of [addAlias, removeAlias, recordDecision]) m.mockReset();
  requireWorkspace.mockReset().mockResolvedValue({
    user: { id: "u1", email: "a@example.com", name: "A" },
    workspace: { id: "ws-1", name: "WS" },
  });
});

describe("thứ tự: tư cách thành viên TRƯỚC khi kiểm dữ liệu", () => {
  it("không phải thành viên + dữ liệu sai → ném lỗi của requireWorkspace, không trả lỗi ô", async () => {
    requireWorkspace.mockRejectedValue(new Error("NEXT_NOT_FOUND"));
    const bad = fd({ alias: "", text: "", source: "", supersedes: "" });
    await expect(addAliasAction("ws-1", "p1", initial, bad)).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    await expect(
      recordDecisionAction("ws-1", "p1", initial, bad),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(addAlias).not.toHaveBeenCalled();
    expect(recordDecision).not.toHaveBeenCalled();
  });
});

describe("addAliasAction", () => {
  it("bí danh sai → lỗi ô alias, runs tăng, KHÔNG chạm dịch vụ", async () => {
    const r = await addAliasAction("ws-1", "p1", initial, fd({ alias: "   " }));
    expect(r.error).toBe(true);
    expect(r.runs).toBe(1);
    expect(r.fieldErrors?.alias).toContain("1-100");
    expect(addAlias).not.toHaveBeenCalled();
  });

  it("hợp lệ → dịch vụ nhận bí danh đã chuẩn hoá (gộp khoảng trắng)", async () => {
    const r = await addAliasAction(
      "ws-1",
      "p1",
      initial,
      fd({ alias: "  Hoa   Lan " }),
    );
    expect(r).toEqual({ message: "Đã thêm bí danh.", error: false, runs: 1 });
    expect(addAlias).toHaveBeenCalledWith({
      actorId: "u1",
      workspaceId: "ws-1",
      projectId: "p1",
      alias: "Hoa Lan",
    });
  });

  it("bí danh đã dùng → lỗi gắn đúng ô alias; quá số bí danh chỉ là lỗi chung", async () => {
    const form = fd({ alias: "Hoa" });
    addAlias.mockRejectedValue(new ConflictError("alias_taken", "x"));
    const taken = await addAliasAction("ws-1", "p1", initial, form);
    expect(taken.fieldErrors?.alias).toContain("Bí danh đã trùng");
    addAlias.mockRejectedValue(new ConflictError("alias_limit", "x"));
    const limit = await addAliasAction("ws-1", "p1", initial, form);
    expect(limit.error).toBe(true);
    expect(limit.fieldErrors).toBeUndefined();
  });

  it("lỗi lạ được ném tiếp, không in ra giao diện", async () => {
    addAlias.mockRejectedValue(new Error("db down"));
    await expect(
      addAliasAction("ws-1", "p1", initial, fd({ alias: "Hoa" })),
    ).rejects.toThrow("db down");
  });
});

describe("removeAliasAction", () => {
  it("thành công và lỗi nghiệp vụ → lời nhắn, không lỗi ô", async () => {
    const ok = await removeAliasAction("ws-1", "p1", "a1", initial);
    expect(ok).toEqual({ message: "Đã bỏ bí danh.", error: false, runs: 1 });
    removeAlias.mockRejectedValue(new NotFoundError());
    const gone = await removeAliasAction("ws-1", "p1", "a1", initial);
    expect(gone.error).toBe(true);
    expect(gone.fieldErrors).toBeUndefined();
  });
});

describe("recordDecisionAction", () => {
  it("dữ liệu sai → lỗi theo ô, KHÔNG chạm dịch vụ", async () => {
    const r = await recordDecisionAction(
      "ws-1",
      "p1",
      initial,
      fd({ text: "   ", source: "", supersedes: "" }),
    );
    expect(r.error).toBe(true);
    expect(r.runs).toBe(1);
    expect(Object.keys(r.fieldErrors ?? {}).sort()).toEqual(["source", "text"]);
    expect(recordDecision).not.toHaveBeenCalled();
  });

  it("thiếu hẳn khoá trong FormData (trang không có ô thay quyết định) vẫn hợp lệ, không gửi supersedesId", async () => {
    const r = await recordDecisionAction(
      "ws-1",
      "p1",
      initial,
      fd({ text: "  Giữ giá  ", source: "s1" }),
    );
    expect(r).toEqual({ message: "Đã ghi quyết định.", error: false, runs: 1 });
    expect(revalidatePath).toHaveBeenCalledWith("/app/ws-1/projects/p1");
    expect(recordDecision).toHaveBeenCalledWith({
      actorId: "u1",
      workspaceId: "ws-1",
      projectId: "p1",
      text: "Giữ giá",
      sourceEvidenceItemId: "s1",
    });
  });

  it("AUD-CODE-107: có khoá chỉ trả biên nhận, không gửi lại cây trang", async () => {
    const requestId = "be05673b-fc07-437e-8036-39049c88b871";
    const entry = {
      id: "d1",
      text: "Giữ giá",
      status: "active",
      decidedAt: new Date(0),
      sourceLabel: "Họp",
      sourceMissing: false,
    };
    recordDecision.mockResolvedValue({
      ...entry,
      sourceItemId: "s1",
      supersededById: null,
    });
    const result = await recordDecisionAction(
      "ws-1",
      "p1",
      initial,
      fd({ text: "Giữ giá", source: "s1", requestId }),
    );
    expect(result.saved).toEqual({ entry, replaces: "" });
    expect(result.error).toBe(false);
    expect(recordDecision).toHaveBeenCalledWith(
      expect.objectContaining({ requestId }),
    );
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("có supersedes → dịch vụ nhận supersedesId", async () => {
    await recordDecisionAction(
      "ws-1",
      "p1",
      initial,
      fd({ text: "Đổi giá", source: "s1", supersedes: "d1" }),
    );
    expect(recordDecision).toHaveBeenCalledWith(
      expect.objectContaining({ supersedesId: "d1" }),
    );
  });

  it("quyết định bị thay không còn hiệu lực → lỗi gắn đúng ô supersedes; không tìm thấy nguồn chỉ là lỗi chung", async () => {
    const form = fd({ text: "Đổi giá", source: "s1", supersedes: "d1" });
    recordDecision.mockRejectedValue(
      new ConflictError("decision_not_active", "x"),
    );
    const stale = await recordDecisionAction("ws-1", "p1", initial, form);
    expect(stale.fieldErrors?.supersedes).toContain("đã bị thay thế");
    recordDecision.mockRejectedValue(new NotFoundError());
    const missing = await recordDecisionAction("ws-1", "p1", initial, form);
    expect(missing.error).toBe(true);
    expect(missing.fieldErrors).toBeUndefined();
  });
});
