import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001: server action tạo workspace tự kiểm lại bằng CÙNG schema với client (client có thể bị bỏ qua).
const create = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
}));
vi.mock("@/src/server/runtime", () => ({
  requireUser: async () => ({ id: "u1", email: "a@example.com", name: "A" }),
  getContainer: () => ({ services: { workspaces: { create } } }),
}));

const { createWorkspaceAction } = await import("@/app/app/actions");
const { ConflictError } = await import("@/src/auth/errors");
const { ValidationError } = await import("@/src/providers/types");

function fd(entries: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

beforeEach(() => {
  create.mockReset();
});

describe("createWorkspaceAction (FE-FORM-001)", () => {
  it("bỏ qua client, gửi tên sai → lỗi theo ô 'name', không chạm dịch vụ", async () => {
    for (const name of ["", "   ", "a".repeat(101), "😀".repeat(51)]) {
      const r = await createWorkspaceAction({ error: null }, fd({ name }));
      expect(r.fieldErrors?.name, JSON.stringify(name)).toBeTruthy();
      expect(r.error).toBeTruthy();
    }
    expect(create).not.toHaveBeenCalled();
  });

  it("thiếu hẳn trường name hoặc name là tệp → lỗi theo ô, không chạm dịch vụ", async () => {
    const noName = await createWorkspaceAction({ error: null }, new FormData());
    expect(noName.fieldErrors?.name).toBeTruthy();
    const file = new FormData();
    file.set("name", new File(["x"], "x.txt"));
    const asFile = await createWorkspaceAction({ error: null }, file);
    expect(asFile.fieldErrors?.name).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });

  it("tên hợp lệ → dịch vụ nhận tên đã chuẩn hoá (NFC, cắt khoảng trắng) rồi chuyển hướng", async () => {
    create.mockResolvedValue({ id: "ws-9", name: "Cửa hàng", role: "owner" });
    await expect(
      createWorkspaceAction(
        { error: null },
        fd({ name: "  Cưa hang  ", isAdmin: "true" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/app/ws-9");
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      actorId: "u1",
      name: "Cưa hang".normalize("NFC"),
    });
  });

  it("quá giới hạn workspace (ConflictError) → lỗi chung, KHÔNG gắn vào ô tên", async () => {
    create.mockRejectedValue(
      new ConflictError("workspace_limit", "Mỗi người tối đa 20 workspace"),
    );
    const r = await createWorkspaceAction(
      { error: null },
      fd({ name: "Thứ 21" }),
    );
    expect(r).toEqual({ error: "Mỗi người tối đa 20 workspace" });
  });

  it("dịch vụ vẫn từ chối tên (ValidationError) → gắn vào ô tên", async () => {
    create.mockRejectedValue(new ValidationError("Tên không hợp lệ"));
    const r = await createWorkspaceAction({ error: null }, fd({ name: "Tên" }));
    expect(r).toEqual({
      error: "Tên không hợp lệ",
      fieldErrors: { name: "Tên không hợp lệ" },
    });
  });

  it("lỗi lạ được ném tiếp để biên lỗi của trang xử lý", async () => {
    create.mockRejectedValue(new Error("db down"));
    await expect(
      createWorkspaceAction({ error: null }, fd({ name: "Tên" })),
    ).rejects.toThrow("db down");
  });
});
