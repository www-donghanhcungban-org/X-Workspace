import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001: ba server action ở trang Tài liệu tự kiểm lại bằng CÙNG schema với client, trước khi chạm dịch vụ.
const ingest = vi.fn();
const createProject = vi.fn();
const list = vi.fn();
const addAlias = vi.fn();
const removeAlias = vi.fn();
const requireWorkspace = vi.hoisted(() => vi.fn());
const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/src/server/runtime", () => ({
  requireWorkspace,
  getContainer: () => ({
    services: {
      evidence: { ingest },
      knowledge: { list, createProject, addAlias, removeAlias },
    },
  }),
}));

const { importDocumentAction, createProjectAction, addAliasAction } =
  await import("@/app/app/[workspaceId]/documents/actions");
const { ConflictError } = await import("@/src/auth/errors");
const { ValidationError } = await import("@/src/providers/types");

const initial = { message: null, error: false, runs: 0 };
function fd(entries: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

beforeEach(() => {
  for (const m of [ingest, createProject, addAlias, removeAlias]) m.mockReset();
  ingest.mockResolvedValue({ duplicate: false });
  requireWorkspace.mockReset().mockResolvedValue({
    user: { id: "u1", email: "a@example.com", name: "A" },
    workspace: { id: "ws-1", name: "WS" },
  });
});

describe("thứ tự: xác thực/tư cách thành viên TRƯỚC khi kiểm dữ liệu", () => {
  it("không phải thành viên + dữ liệu sai → ném lỗi của requireWorkspace, không trả lỗi ô", async () => {
    requireWorkspace.mockRejectedValue(new Error("NEXT_NOT_FOUND"));
    const bad = fd({ title: "", content: "", name: "", alias: "" });
    await expect(importDocumentAction("ws-1", initial, bad)).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    await expect(createProjectAction("ws-1", initial, bad)).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    await expect(addAliasAction("ws-1", "p1", initial, bad)).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    expect(ingest).not.toHaveBeenCalled();
  });
});

describe("importDocumentAction", () => {
  it("bỏ qua client, gửi dữ liệu sai → lỗi theo ô, runs tăng, KHÔNG chạm dịch vụ", async () => {
    const r = await importDocumentAction(
      "ws-1",
      initial,
      fd({ title: "   ", content: "" }),
    );
    expect(r.error).toBe(true);
    expect(r.runs).toBe(1);
    expect(Object.keys(r.fieldErrors ?? {}).sort()).toEqual([
      "content",
      "title",
    ]);
    expect(ingest).not.toHaveBeenCalled();
  });

  it("hợp lệ → dịch vụ nhận tiêu đề đã chuẩn hoá và nội dung NGUYÊN VĂN", async () => {
    const r = await importDocumentAction(
      "ws-1",
      initial,
      fd({ title: " Café ", content: "  nội dung  " }),
    );
    expect(r).toEqual({
      message: "Đã nhập tài liệu. Tìm được ở mục Tìm kiếm.",
      error: false,
      runs: 1,
    });
    expect(ingest).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: "u1",
        workspaceId: "ws-1",
        source: "document",
        externalId: "Café",
        content: "  nội dung  ",
      }),
    );
  });

  it("tài liệu trùng (duplicate) là thông báo, không phải lỗi", async () => {
    ingest.mockResolvedValue({ duplicate: true });
    const r = await importDocumentAction(
      "ws-1",
      initial,
      fd({ title: "T", content: "C" }),
    );
    expect(r.error).toBe(false);
    expect(r.message).toContain("đã có");
  });

  it("dịch vụ từ chối (ValidationError) → lỗi chung, không thành lỗi ô; lỗi lạ được ném tiếp", async () => {
    ingest.mockRejectedValue(new ValidationError("Từ dịch vụ"));
    const form = fd({ title: "T", content: "C" });
    expect(await importDocumentAction("ws-1", initial, form)).toEqual({
      message: "Từ dịch vụ",
      error: true,
      runs: 1,
    });
    ingest.mockRejectedValue(new Error("db down"));
    await expect(importDocumentAction("ws-1", initial, form)).rejects.toThrow(
      "db down",
    );
  });
});

describe("createProjectAction", () => {
  it("AUD-CODE-118 giữ xác nhận khi đọc danh sách lỗi sau ghi", async () => {
    createProject.mockResolvedValueOnce({ id: "p", name: "Shop" });
    list.mockRejectedValueOnce(new Error("statement timeout"));
    const result = await createProjectAction(
      "ws-1",
      initial,
      fd({ name: "Shop", requestId: crypto.randomUUID() }),
    );
    expect(result).toMatchObject({
      error: false,
      runs: 1,
      message: expect.stringMatching(/Đã tạo dự án.*Tải lại/),
    });
    expect(result.projects).toBeUndefined();
    expect(createProject).toHaveBeenCalledTimes(1);
  });
  it("AUD-CODE-119 phân biệt khoá của dự án đã xoá", async () => {
    createProject.mockRejectedValueOnce(
      new ConflictError("project_erased", "internal"),
    );
    const result = await createProjectAction(
      "ws-1",
      initial,
      fd({ name: "Shop", requestId: crypto.randomUUID() }),
    );
    expect(result.error).toBe(true);
    expect(result.message).toContain("đã bị xoá");
  });
  it("trả biên nhận cho lần gửi có khoá, giữ nguyên cây biểu mẫu", async () => {
    revalidatePath.mockClear();
    const project = { id: "p1", name: "Shop" };
    const requestId = crypto.randomUUID();
    createProject.mockResolvedValue(project);
    const projects = [{ ...project, aliases: [] }];
    list.mockResolvedValue(projects);
    const result = await createProjectAction(
      "ws-1",
      initial,
      fd({ name: project.name, requestId }),
    );
    expect(createProject).toHaveBeenCalledWith(
      expect.objectContaining({ requestId }),
    );
    expect(result.projects).toEqual(projects);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
  it("tên rỗng → lỗi ô name, không chạm dịch vụ", async () => {
    const r = await createProjectAction("ws-1", initial, fd({ name: "  " }));
    expect(r.fieldErrors).toEqual({ name: "Tên dự án phải dài 1-100 ký tự" });
    expect(createProject).not.toHaveBeenCalled();
  });

  it("hợp lệ → dịch vụ nhận tên đã chuẩn hoá (gộp khoảng trắng)", async () => {
    const r = await createProjectAction(
      "ws-1",
      initial,
      fd({ name: " Cửa   hàng Hoa " }),
    );
    expect(r).toEqual({ message: "Đã tạo dự án.", error: false, runs: 1 });
    expect(createProject).toHaveBeenCalledWith({
      actorId: "u1",
      workspaceId: "ws-1",
      name: "Cửa hàng Hoa",
    });
  });

  it("trùng tên (name_taken) → lỗi gắn đúng ô name; quá số dự án (project_limit) chỉ là lỗi chung", async () => {
    const form = fd({ name: "Hoa" });
    createProject.mockRejectedValue(
      new ConflictError("name_taken", "Đã có dự án trùng tên"),
    );
    const taken = await createProjectAction("ws-1", initial, form);
    expect(taken.fieldErrors).toEqual({
      name: "Tên đã trùng với một dự án hoặc bí danh khác trong workspace.",
    });
    createProject.mockRejectedValue(
      new ConflictError("project_limit", "Mỗi workspace tối đa 200 dự án"),
    );
    const limit = await createProjectAction("ws-1", initial, form);
    expect(limit.fieldErrors).toBeUndefined();
    expect(limit.message).toBe("Workspace đã đạt số lượng dự án tối đa.");
    expect(limit.error).toBe(true);
  });
});

describe("addAliasAction", () => {
  it("bí danh sai → lỗi ô alias, không chạm dịch vụ", async () => {
    const r = await addAliasAction(
      "ws-1",
      "p1",
      initial,
      fd({ alias: "a".repeat(101) }),
    );
    expect(r.fieldErrors).toEqual({ alias: "Bí danh phải dài 1-100 ký tự" });
    expect(addAlias).not.toHaveBeenCalled();
  });

  it("hợp lệ → dịch vụ nhận bí danh đã chuẩn hoá", async () => {
    const r = await addAliasAction(
      "ws-1",
      "p1",
      initial,
      fd({ alias: " Hoa  Sài Gòn " }),
    );
    expect(r.error).toBe(false);
    expect(addAlias).toHaveBeenCalledWith({
      actorId: "u1",
      workspaceId: "ws-1",
      projectId: "p1",
      alias: "Hoa Sài Gòn",
    });
  });

  it("bí danh đã dùng (alias_taken) → lỗi gắn đúng ô alias; đạt số bí danh tối đa (alias_limit) chỉ là lỗi chung", async () => {
    const form = fd({ alias: "Hoa" });
    addAlias.mockRejectedValue(
      new ConflictError("alias_taken", "Bí danh đã được dùng"),
    );
    const taken = await addAliasAction("ws-1", "p1", initial, form);
    expect(taken.fieldErrors?.alias).toContain("Bí danh đã trùng");
    addAlias.mockRejectedValue(
      new ConflictError("alias_limit", "Mỗi dự án tối đa 20 bí danh"),
    );
    const limit = await addAliasAction("ws-1", "p1", initial, form);
    expect(limit.fieldErrors).toBeUndefined();
    expect(limit.message).toBe("Dự án đã đạt số lượng bí danh tối đa.");
  });
});
