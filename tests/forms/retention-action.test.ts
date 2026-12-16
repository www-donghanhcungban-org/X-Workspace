import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001: server action đặt thời hạn lưu tin tự kiểm lại bằng CÙNG schema với client.
const setRetention = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/src/server/runtime", () => ({
  requireWorkspace: async () => ({
    user: { id: "u1", email: "a@example.com", name: "A" },
    workspace: { id: "ws-1", name: "WS" },
  }),
  getContainer: () => ({ services: { workspaces: { setRetention } } }),
}));

const { setRetentionAction } = await import("@/app/app/[workspaceId]/actions");
const { ValidationError } = await import("@/src/providers/types");
const { ForbiddenError } = await import("@/src/auth/errors");

const initial = { error: null, saved: false };
function fd(entries: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

beforeEach(() => {
  setRetention.mockReset();
  setRetention.mockResolvedValue({});
});

describe("setRetentionAction (FE-FORM-001)", () => {
  it("bỏ qua client, gửi số ngày sai → lỗi theo ô days, không chạm dịch vụ", async () => {
    for (const days of ["0", "-5", "36501", "1.5", "abc"]) {
      const r = await setRetentionAction("ws-1", initial, fd({ days }));
      expect(r.fieldErrors?.days, days).toContain("1-36500");
      expect(r.saved).toBe(false);
    }
    expect(setRetention).not.toHaveBeenCalled();
  });

  it("giá trị ô tick lạ → lỗi theo ô forever, không chạm dịch vụ", async () => {
    const r = await setRetentionAction(
      "ws-1",
      initial,
      fd({ days: "30", forever: "yes" }),
    );
    expect(r.fieldErrors?.forever).toBeTruthy();
    expect(setRetention).not.toHaveBeenCalled();
  });

  it("hợp lệ → dịch vụ nhận days là số (hoặc null khi bỏ trống) và forever là boolean", async () => {
    const a = await setRetentionAction(
      "ws-1",
      initial,
      fd({ days: " 90 ", forever: "on" }),
    );
    expect(a).toEqual({ error: null, saved: true });
    expect(setRetention).toHaveBeenLastCalledWith({
      actorId: "u1",
      workspaceId: "ws-1",
      days: 90,
      forever: true,
    });
    await setRetentionAction("ws-1", initial, fd({ days: "" }));
    expect(setRetention).toHaveBeenLastCalledWith({
      actorId: "u1",
      workspaceId: "ws-1",
      days: null,
      forever: false,
    });
  });

  it("không phải chủ workspace (ForbiddenError) → lỗi chung, KHÔNG thành lỗi theo ô", async () => {
    setRetention.mockRejectedValue(new ForbiddenError());
    const r = await setRetentionAction("ws-1", initial, fd({ days: "30" }));
    expect(r).toEqual({
      error: "Chỉ chủ workspace đổi được thời hạn lưu.",
      saved: false,
    });
  });

  it("dịch vụ vẫn từ chối (ValidationError) → lỗi chung có thông điệp của dịch vụ", async () => {
    setRetention.mockRejectedValue(new ValidationError("Từ dịch vụ"));
    const r = await setRetentionAction("ws-1", initial, fd({ days: "30" }));
    expect(r).toEqual({ error: "Từ dịch vụ", saved: false });
  });

  it("lỗi lạ được ném tiếp", async () => {
    setRetention.mockRejectedValue(new Error("db down"));
    await expect(
      setRetentionAction("ws-1", initial, fd({ days: "30" })),
    ).rejects.toThrow("db down");
  });
});
