import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001: ba server action ở trang Kết nối tự kiểm lại bằng CÙNG schema với client, trước khi chạm dịch vụ.
const create = vi.fn();
const add = vi.fn();
const setWebhookSecret = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/src/server/runtime", () => ({
  requireWorkspace: async () => ({
    user: { id: "u1", email: "a@example.com", name: "A" },
    workspace: { id: "ws-1", name: "WS" },
  }),
  getContainer: () => ({
    services: {
      connections: { create, setWebhookSecret },
      accounts: { add },
    },
  }),
}));

const { addConnectionAction, addAccountAction, setWebhookSecretAction } =
  await import("@/app/app/[workspaceId]/connections/actions");
const { ValidationError } = await import("@/src/providers/types");
const { ConflictError, ForbiddenError } = await import("@/src/auth/errors");

const initial = { error: null };
function fd(entries: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}
const SECRET = "s".repeat(20);

beforeEach(() => {
  for (const m of [create, add, setWebhookSecret]) {
    m.mockReset();
    m.mockResolvedValue({});
  }
});

// AUD-A11Y-011: trạng thái server trả về form không bao giờ mang giá trị bí mật đã gửi, ở mọi nhánh từ chối.
describe("trạng thái trả về không chứa bí mật đã gửi", () => {
  const LEAK = "bi-mat-khong-duoc-lo";
  const states = async () => [
    await addConnectionAction(
      "ws-1",
      initial,
      fd({ provider: "demo", label: "L", credentials: LEAK }),
    ),
    // schema từ chối: nhãn rỗng / secret có khoảng trắng
    await addConnectionAction(
      "ws-1",
      initial,
      fd({ provider: "demo", label: " ", credentials: LEAK }),
    ),
    await setWebhookSecretAction(
      "ws-1",
      "c-1",
      initial,
      fd({ secret: `${LEAK} x` }),
    ),
    await setWebhookSecretAction("ws-1", "c-1", initial, fd({ secret: LEAK })),
  ];

  it.each([
    ["lỗi dữ liệu", () => new ValidationError("không hợp lệ")],
    ["trùng nhãn", () => new ConflictError("duplicate_label", "trùng")],
    ["không có quyền", () => new ForbiddenError("cấm")],
  ])("dịch vụ từ chối: %s", async (_name, error) => {
    create.mockRejectedValue(error());
    setWebhookSecret.mockRejectedValue(error());
    for (const s of await states()) {
      expect(s.error).toBeTruthy();
      expect(JSON.stringify(s)).not.toContain(LEAK);
    }
  });
});

describe("addConnectionAction", () => {
  it("bỏ qua client, gửi dữ liệu sai → lỗi theo ô, KHÔNG chạm dịch vụ", async () => {
    const r = await addConnectionAction(
      "ws-1",
      initial,
      fd({ provider: "demo", label: "   ", credentials: "  " }),
    );
    expect(r.fieldErrors).toEqual({
      label: "Nhãn không được rỗng",
      credentials: "Khoá không được rỗng",
    });
    expect(r.ok).toBeUndefined();
    // form dựa vào `error` khác rỗng để phân biệt "đã bị từ chối" với "chưa chạy" (kể cả khi chỉ có lỗi theo ô)
    expect(r.error).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });

  it("thiếu hẳn khoá trong FormData coi như rỗng (không ném)", async () => {
    const r = await addConnectionAction("ws-1", initial, fd({}));
    expect(Object.keys(r.fieldErrors ?? {}).sort()).toEqual([
      "credentials",
      "label",
      "provider",
    ]);
  });

  it("hợp lệ → dịch vụ nhận nhãn đã chuẩn hoá và khoá nguyên văn", async () => {
    const r = await addConnectionAction(
      "ws-1",
      initial,
      fd({ provider: "demo", label: " Café ", credentials: " k " }),
    );
    expect(r).toEqual({ error: null, ok: true });
    expect(create).toHaveBeenCalledWith({
      actorId: "u1",
      workspaceId: "ws-1",
      provider: "demo",
      label: "Café",
      credentials: " k ",
    });
  });

  it("dịch vụ từ chối (nguồn không tồn tại) → lỗi chung có thông điệp của dịch vụ, không thành lỗi ô", async () => {
    create.mockRejectedValue(
      new ValidationError("Nguồn dữ liệu không tồn tại"),
    );
    const r = await addConnectionAction(
      "ws-1",
      initial,
      fd({ provider: "zzz", label: "L", credentials: "k" }),
    );
    expect(r).toEqual({ error: "Nguồn dữ liệu không tồn tại" });
  });

  it("trùng nhãn (ConflictError) → lỗi gắn đúng ô nhãn, kèm thông điệp chung", async () => {
    create.mockRejectedValue(
      new ConflictError(
        "duplicate_label",
        "Đã có kết nối cùng nguồn và nhãn này",
      ),
    );
    const r = await addConnectionAction(
      "ws-1",
      initial,
      fd({ provider: "demo", label: "L", credentials: "k" }),
    );
    expect(r).toEqual({
      error: "Đã có kết nối cùng nguồn và nhãn này",
      fieldErrors: { label: "Đã có kết nối cùng nguồn và nhãn này" },
    });
  });

  it("xung đột KHÁC (không phải trùng nhãn) chỉ là lỗi chung, không bị gắn nhầm vào ô nhãn", async () => {
    create.mockRejectedValue(
      new ConflictError("memberships_changed", "Danh sách thành viên đã đổi"),
    );
    const r = await addConnectionAction(
      "ws-1",
      initial,
      fd({ provider: "demo", label: "L", credentials: "k" }),
    );
    expect(r).toEqual({ error: "Danh sách thành viên đã đổi" });
  });

  it("không có quyền → lỗi chung; lỗi lạ được ném tiếp", async () => {
    const form = fd({ provider: "demo", label: "L", credentials: "k" });
    create.mockRejectedValue(new ForbiddenError());
    expect(await addConnectionAction("ws-1", initial, form)).toEqual({
      error: "Bạn không có quyền thực hiện thao tác này.",
    });
    create.mockRejectedValue(new Error("db down"));
    await expect(addConnectionAction("ws-1", initial, form)).rejects.toThrow(
      "db down",
    );
  });
});

describe("setWebhookSecretAction", () => {
  it("secret sai (ngắn / có khoảng trắng) → lỗi ô secret, KHÔNG chạm dịch vụ", async () => {
    for (const secret of ["ngan", ` ${SECRET}`, `${SECRET} x`, ""]) {
      const r = await setWebhookSecretAction(
        "ws-1",
        "c1",
        initial,
        fd({ secret }),
      );
      expect(r.fieldErrors?.secret, JSON.stringify(secret)).toContain("16-256");
      expect(r.error, JSON.stringify(secret)).toBeTruthy();
    }
    expect(setWebhookSecret).not.toHaveBeenCalled();
  });

  it("hợp lệ → dịch vụ nhận secret NGUYÊN VĂN", async () => {
    const r = await setWebhookSecretAction(
      "ws-1",
      "c1",
      initial,
      fd({ secret: SECRET }),
    );
    expect(r).toEqual({ error: null, ok: true });
    expect(setWebhookSecret).toHaveBeenCalledWith({
      actorId: "u1",
      workspaceId: "ws-1",
      connectionId: "c1",
      secret: SECRET,
    });
  });
});

describe("addAccountAction", () => {
  it("trường sai → lỗi theo ô, KHÔNG chạm dịch vụ", async () => {
    const r = await addAccountAction(
      "ws-1",
      "c1",
      initial,
      fd({
        platform: "facebook",
        externalId: "",
        displayName: "x".repeat(201),
      }),
    );
    expect(r.fieldErrors).toEqual({
      externalId: "Mã tài khoản phải dài 1-200 ký tự",
      displayName: "Tên hiển thị phải dài 1-200 ký tự",
    });
    expect(r.error).toBeTruthy();
    expect(add).not.toHaveBeenCalled();
  });

  it("hợp lệ → dịch vụ nhận mã và tên đã chuẩn hoá", async () => {
    const r = await addAccountAction(
      "ws-1",
      "c1",
      initial,
      fd({ platform: "facebook", externalId: " 42 ", displayName: " Trang " }),
    );
    expect(r).toEqual({ error: null, ok: true });
    expect(add).toHaveBeenCalledWith({
      actorId: "u1",
      workspaceId: "ws-1",
      connectionId: "c1",
      platform: "facebook",
      externalId: "42",
      displayName: "Trang",
    });
  });

  it("trùng tài khoản (ConflictError) → lỗi gắn đúng ô mã tài khoản", async () => {
    add.mockRejectedValue(
      new ConflictError(
        "duplicate_account",
        "Tài khoản này đã được thêm vào kết nối",
      ),
    );
    const r = await addAccountAction(
      "ws-1",
      "c1",
      initial,
      fd({ platform: "facebook", externalId: "1", displayName: "T" }),
    );
    expect(r.fieldErrors).toEqual({
      externalId: "Tài khoản này đã được thêm vào kết nối",
    });
  });

  it("dịch vụ từ chối nền tảng → lỗi chung", async () => {
    add.mockRejectedValue(
      new ValidationError("Nguồn dữ liệu này không hỗ trợ nền tảng đó"),
    );
    const r = await addAccountAction(
      "ws-1",
      "c1",
      initial,
      fd({ platform: "tiktok", externalId: "1", displayName: "T" }),
    );
    expect(r).toEqual({ error: "Nguồn dữ liệu này không hỗ trợ nền tảng đó" });
  });
});
