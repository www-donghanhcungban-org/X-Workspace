// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001 + FE-FORM-002 cho form xoá tài khoản: schema dùng chung chặn ở client, lỗi theo ô, ô tích được giữ sau
// lỗi server còn mật khẩu thì KHÔNG (D-149).
const deleteAccount = vi.hoisted(() => vi.fn());
vi.mock("@/app/app/account/actions", () => ({
  deleteAccountAction: deleteAccount,
}));

const { DeleteAccountForm } =
  await import("@/app/app/account/delete-account-form");

const PASSWORD_REQUIRED = "Hãy nhập mật khẩu để xác nhận.";
const CONFIRM_REQUIRED = "Hãy tích ô xác nhận để xoá tài khoản.";
const pw = () => screen.getByLabelText("Nhập lại mật khẩu để xác nhận");
const confirm = () => screen.getByLabelText(/Tôi hiểu việc xoá/);
const submit = () => {
  const form = (pw() as HTMLInputElement).form;
  expect(form).not.toBeNull();
  fireEvent.submit(form!);
};
const type = (el: HTMLElement, value: string) =>
  fireEvent.change(el, { target: { value } });

beforeEach(() => {
  deleteAccount.mockReset().mockResolvedValue({
    message: null,
    error: false,
    runs: 1,
  });
});

describe("DeleteAccountForm", () => {
  it("ô mật khẩu là type=password (che trên màn hình; việc không giữ lại do secretField trong schema lo)", () => {
    render(<DeleteAccountForm />);
    expect(pw()).toHaveAttribute("type", "password");
    expect(pw()).toHaveAttribute("autocomplete", "current-password");
  });

  it("chưa có lỗi: hai ô không có aria-invalid / aria-describedby", () => {
    render(<DeleteAccountForm />);
    expect(screen.getAllByLabelText(/.+/)).toHaveLength(2);
    for (const el of [pw(), confirm()]) {
      expect(el).not.toHaveAttribute("aria-invalid");
      expect(el).not.toHaveAttribute("aria-describedby");
    }
  });

  it("để trống cả hai: mỗi ô báo lỗi riêng, KHÔNG gọi action", async () => {
    render(<DeleteAccountForm />);
    submit();
    await waitFor(() =>
      expect(pw()).toHaveAccessibleDescription(PASSWORD_REQUIRED),
    );
    expect(confirm()).toHaveAccessibleDescription(CONFIRM_REQUIRED);
    expect(pw()).toHaveAttribute("aria-invalid", "true");
    expect(confirm()).toHaveAttribute("aria-invalid", "true");
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("có mật khẩu nhưng chưa tích: chỉ ô tích bị đánh dấu", async () => {
    render(<DeleteAccountForm />);
    type(pw(), "mk");
    submit();
    await waitFor(() =>
      expect(confirm()).toHaveAttribute("aria-invalid", "true"),
    );
    expect(pw()).not.toHaveAttribute("aria-invalid");
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("hợp lệ: action nhận mật khẩu và confirm=on", async () => {
    render(<DeleteAccountForm />);
    type(pw(), "mk");
    fireEvent.click(confirm());
    submit();
    await waitFor(() => expect(deleteAccount).toHaveBeenCalledTimes(1));
    const sent = deleteAccount.mock.calls[0]![1] as FormData;
    expect(sent.get("password")).toBe("mk");
    expect(sent.get("confirm")).toBe("on");
  });

  it("mật khẩu sai từ server: ô mật khẩu bị đánh dấu, ô tích được GIỮ, mật khẩu bị xoá", async () => {
    deleteAccount.mockResolvedValue({
      message: "Mật khẩu không đúng.",
      error: true,
      runs: 1,
      fieldErrors: { password: "Mật khẩu không đúng." },
    });
    render(<DeleteAccountForm />);
    type(pw(), "sai");
    fireEvent.click(confirm());
    submit();
    await waitFor(() =>
      expect(pw()).toHaveAccessibleDescription("Mật khẩu không đúng."),
    );
    expect(pw()).toHaveAttribute("aria-invalid", "true");
    expect((confirm() as HTMLInputElement).checked).toBe(true);
    expect((pw() as HTMLInputElement).value).toBe("");
  });

  it("lỗi chung từ server (xung đột): các ô chỉ được MÔ TẢ, không bị đánh dấu sai", async () => {
    const GENERAL = "Hãy chuyển quyền chủ workspace trước.";
    deleteAccount.mockResolvedValue({
      message: GENERAL,
      error: true,
      runs: 1,
    });
    render(<DeleteAccountForm />);
    type(pw(), "mk");
    fireEvent.click(confirm());
    submit();
    await waitFor(() => expect(pw()).toHaveAccessibleDescription(GENERAL));
    expect(confirm()).toHaveAccessibleDescription(GENERAL);
    expect(pw()).not.toHaveAttribute("aria-invalid");
    expect(confirm()).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("status")).toHaveTextContent(GENERAL);
    expect((confirm() as HTMLInputElement).checked).toBe(true);
  });
});
