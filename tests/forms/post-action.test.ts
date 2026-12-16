import { beforeEach, describe, expect, it, vi } from "vitest";

const schedule = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/src/server/runtime", () => ({
  requireWorkspace: async () => ({
    user: { id: "u1", email: "a@example.com", name: "A" },
    workspace: { id: "ws-1", name: "WS" },
  }),
  getContainer: () => ({ services: { posts: { schedule } } }),
}));

const { createPostAction } =
  await import("@/app/app/[workspaceId]/posts/actions");

function fd(entries: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

beforeEach(() => {
  schedule.mockReset();
});

describe("createPostAction (FE-FORM-001, FE-FORM-002)", () => {
  it("server dùng đồng hồ của mình từ chối giờ quá khứ theo ô", async () => {
    const r = await createPostAction(
      "ws-1",
      { error: null, created: 0 },
      fd({
        accountId: "acc-1",
        text: "Nội dung",
        idempotencyKey: "k1",
        scheduledAt: "2020-01-01T12:00:00Z",
      }),
    );
    expect(r.fieldErrors?.scheduledAt).toBe("Giờ hẹn phải ở tương lai");
    expect(schedule).not.toHaveBeenCalled();
  });
  it("accountId/text rỗng → fieldErrors theo trường, không gọi dịch vụ", async () => {
    const r = await createPostAction(
      "ws-1",
      { error: null, created: 0 },
      fd({ accountId: "", text: "", idempotencyKey: "k1" }),
    );
    expect(schedule).not.toHaveBeenCalled();
    expect(r.fieldErrors?.accountId).toBe("Chọn tài khoản");
    expect(r.fieldErrors?.text).toBe("Nội dung bài đăng không được rỗng");
    expect(r.error).toMatch(/sửa các trường/);
  });

  it("dữ liệu hợp lệ → gọi dịch vụ với dữ liệu đã làm sạch, tăng created", async () => {
    schedule.mockResolvedValue({ id: "post-1" });
    const r = await createPostAction(
      "ws-1",
      { error: null, created: 0 },
      fd({ accountId: "acc-1", text: "  Xin chào  ", idempotencyKey: "k1" }),
    );
    expect(schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: "u1",
        workspaceId: "ws-1",
        accountId: "acc-1",
        text: "Xin chào",
        scheduledAt: undefined,
        idempotencyKey: "k1",
      }),
    );
    expect(r).toEqual({ error: null, fieldErrors: undefined, created: 1 });
  });

  it("chuẩn hoá xuống dòng multipart trước khi chuyển nội dung cho dịch vụ", async () => {
    schedule.mockResolvedValue({ id: "post-1" });
    await createPostAction(
      "ws-1",
      { error: null, created: 0 },
      fd({
        accountId: "acc-1",
        text: "dòng một\r\ndòng hai\rdòng ba",
        idempotencyKey: "k1",
      }),
    );
    expect(schedule).toHaveBeenCalledWith(
      expect.objectContaining({ text: "dòng một\ndòng hai\ndòng ba" }),
    );
  });

  it("tệp ở trường nội dung không được chuyển thành chuỗi và đăng bài", async () => {
    const form = fd({ accountId: "acc-1", idempotencyKey: "k1" });
    form.set("text", new File(["không phải văn bản"], "input.txt"));
    const result = await createPostAction(
      "ws-1",
      { error: null, created: 0 },
      form,
    );
    expect(result.fieldErrors?.text).toBe("Nội dung bài đăng không được rỗng");
    expect(schedule).not.toHaveBeenCalled();
  });

  it("dịch vụ ném ValidationError (vd trùng idempotency key) → lỗi chung, không fieldErrors", async () => {
    const { ValidationError } = await import("@/src/auth/errors");
    schedule.mockRejectedValue(new ValidationError("Khoá idempotency đã dùng"));
    const r = await createPostAction(
      "ws-1",
      { error: null, created: 0 },
      fd({ accountId: "acc-1", text: "Xin chào", idempotencyKey: "k1" }),
    );
    expect(r.error).toBe("Khoá idempotency đã dùng");
    expect(r.fieldErrors).toBeUndefined();
  });

  // AUD-CODE-008: submit trước đó để lại fieldErrors (vd giờ hẹn quá khứ); submit sau dữ liệu hợp lệ nhưng
  // dịch vụ ném Forbidden/NotFound — fieldErrors cũ phải bị xoá, không thì post-form.tsx ẩn mất lỗi thật.
  const prevWithStaleFieldErrors = {
    error: "Vui lòng sửa các trường bị đánh dấu.",
    fieldErrors: { scheduledAt: "Giờ hẹn phải ở tương lai" },
    created: 0,
  };

  it("dịch vụ ném ForbiddenError sau khi đã có fieldErrors cũ → xoá fieldErrors cũ, hiện đúng lỗi quyền", async () => {
    const { ForbiddenError } = await import("@/src/auth/errors");
    schedule.mockRejectedValue(new ForbiddenError("không có quyền"));
    const r = await createPostAction(
      "ws-1",
      prevWithStaleFieldErrors,
      fd({ accountId: "acc-1", text: "Xin chào", idempotencyKey: "k1" }),
    );
    expect(r.error).toBe("Bạn không có quyền đăng bài.");
    expect(r.fieldErrors).toBeUndefined();
  });

  it("dịch vụ ném NotFoundError sau khi đã có fieldErrors cũ → xoá fieldErrors cũ, hiện đúng lỗi không tìm thấy", async () => {
    const { NotFoundError } = await import("@/src/auth/errors");
    schedule.mockRejectedValue(new NotFoundError("acc-1"));
    const r = await createPostAction(
      "ws-1",
      prevWithStaleFieldErrors,
      fd({ accountId: "acc-1", text: "Xin chào", idempotencyKey: "k1" }),
    );
    expect(r.error).toBe("Không tìm thấy tài khoản đã chọn.");
    expect(r.fieldErrors).toBeUndefined();
  });
});
