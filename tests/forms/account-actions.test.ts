import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001: deleteAccountAction tự kiểm lại bằng CÙNG schema với client, TRƯỚC khi chạm dịch vụ xoá tài khoản.
const deleteAccount = vi.fn();
const requireUser = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
}));
const logged = vi.hoisted(() => ({
  warn: vi.fn(),
  info: vi.fn(),
}));
vi.mock("@/src/log/process", () => ({ defaultLogger: () => logged }));
vi.mock("@/src/server/runtime", () => ({
  requireUser,
  requestSecurityInfo: async () => ({
    sourceIp: "203.0.113.7",
    userAgent: "ua-test",
    requestId: "req-1",
  }),
  getContainer: () => ({ services: { accountRights: { deleteAccount } } }),
}));

const { deleteAccountAction } = await import("@/app/app/account/actions");
const { CONFIRM_REQUIRED_MESSAGE, PASSWORD_REQUIRED_MESSAGE } =
  await import("@/app/app/account/delete-account-schema");
const { ConflictError, ForbiddenError } = await import("@/src/auth/errors");

const initial = { message: null, error: false, runs: 0 };
function fd(entries: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

beforeEach(() => {
  deleteAccount.mockReset();
  logged.warn.mockReset();
  logged.info.mockReset();
  requireUser.mockReset().mockResolvedValue({ id: "u1" });
});

describe("deleteAccountAction", () => {
  it("chưa đăng nhập → ném lỗi của requireUser, không trả lỗi ô", async () => {
    requireUser.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));
    await expect(deleteAccountAction(initial, fd({}))).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("thiếu mật khẩu hoặc chưa tích → lỗi theo ô, runs tăng, KHÔNG chạm dịch vụ", async () => {
    const a = await deleteAccountAction(
      initial,
      fd({ password: "", confirm: "on" }),
    );
    expect(a.fieldErrors).toEqual({ password: PASSWORD_REQUIRED_MESSAGE });
    expect(a.error).toBe(true);
    expect(a.runs).toBe(1);
    const b = await deleteAccountAction(initial, fd({ password: "mk" }));
    expect(b.fieldErrors).toEqual({ confirm: CONFIRM_REQUIRED_MESSAGE });
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("hợp lệ → dịch vụ nhận id từ PHIÊN và mật khẩu nguyên văn, rồi chuyển về /login", async () => {
    deleteAccount.mockResolvedValue({});
    await expect(
      deleteAccountAction(
        initial,
        fd({ password: " mk có khoảng trắng ", confirm: "on", userId: "evil" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(deleteAccount).toHaveBeenCalledWith({
      userId: "u1",
      password: " mk có khoảng trắng ",
    });
  });

  it("mật khẩu sai → lỗi gắn ô mật khẩu", async () => {
    deleteAccount.mockRejectedValue(new ForbiddenError("Mật khẩu không đúng"));
    const r = await deleteAccountAction(
      { ...initial, runs: 4 },
      fd({ password: "sai", confirm: "on" }),
    );
    expect(r).toEqual({
      message: "Mật khẩu không đúng.",
      error: true,
      runs: 5,
      fieldErrors: { password: "Mật khẩu không đúng." },
    });
    // AUD-SEC-018: một sự kiện an ninh authz.denied, có người thực hiện và nguồn; không có mật khẩu.
    expect(logged.warn).toHaveBeenCalledTimes(1);
    const [msg, fields] = logged.warn.mock.calls[0]!;
    expect(msg).toBe("security event: authz.denied");
    expect(fields).toMatchObject({
      event: "authz.denied",
      outcome: "denied",
      actor: "u1",
      target_type: "account",
      target_id: "u1",
      source_ip: "203.0.113.7",
      user_agent: "ua-test",
      request_id: "req-1",
    });
    expect(JSON.stringify(logged.warn.mock.calls)).not.toContain("sai");
  });

  it("thành công hoặc lỗi không liên quan mật khẩu → KHÔNG phát sự kiện an ninh", async () => {
    deleteAccount.mockRejectedValue(
      new ConflictError("last_owner", "Hãy chuyển quyền chủ workspace trước."),
    );
    await deleteAccountAction(initial, fd({ password: "mk", confirm: "on" }));
    deleteAccount.mockResolvedValue({});
    await deleteAccountAction(
      initial,
      fd({ password: "mk", confirm: "on" }),
    ).catch(() => undefined);
    expect(logged.warn).not.toHaveBeenCalled();
    expect(logged.info).not.toHaveBeenCalled();
  });

  it("xung đột (còn người khác trong workspace) → lỗi chung, không gắn ô nào", async () => {
    deleteAccount.mockRejectedValue(
      new ConflictError("last_owner", "Hãy chuyển quyền chủ workspace trước."),
    );
    const r = await deleteAccountAction(
      initial,
      fd({ password: "mk", confirm: "on" }),
    );
    expect(r.error).toBe(true);
    expect(r.message).toBe("Hãy chuyển quyền chủ workspace trước.");
    expect(r.fieldErrors).toBeUndefined();
  });

  it("bị khoá vì sai mật khẩu quá nhiều lần (AUD-SEC-016) → lỗi chung có lời hướng dẫn, KHÔNG gắn ô mật khẩu", async () => {
    deleteAccount.mockRejectedValue(
      new ConflictError(
        "too_many_attempts",
        "Nhập sai mật khẩu quá nhiều lần. Hãy thử lại sau ít phút.",
      ),
    );
    const r = await deleteAccountAction(
      initial,
      fd({ password: "mk", confirm: "on" }),
    );
    expect(r.error).toBe(true);
    expect(r.message).toBe(
      "Nhập sai mật khẩu quá nhiều lần. Hãy thử lại sau ít phút.",
    );
    expect(r.fieldErrors).toBeUndefined();
    expect(logged.warn).toHaveBeenCalledTimes(1);
    expect(logged.warn.mock.calls[0]![1]).toMatchObject({
      event: "auth.login_locked",
      outcome: "denied",
      actor: "u1",
      target_type: "account",
      source_ip: "203.0.113.7",
    });
  });

  it("lỗi lạ được ném lại cho biên lỗi của trang", async () => {
    deleteAccount.mockRejectedValue(new Error("boom"));
    await expect(
      deleteAccountAction(initial, fd({ password: "mk", confirm: "on" })),
    ).rejects.toThrow("boom");
  });
});
