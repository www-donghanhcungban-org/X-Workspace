// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001 + FE-FORM-002 cho form thời hạn lưu tin: schema dùng chung chặn ở client, lỗi theo từng ô.
const action = vi.hoisted(() => vi.fn());
vi.mock("@/app/app/[workspaceId]/actions", () => ({
  setRetentionAction: action,
}));

const { RetentionForm } =
  await import("@/app/app/[workspaceId]/retention-form");

const submit = (el: HTMLElement) => {
  const form = (el as HTMLInputElement).form;
  expect(form).not.toBeNull();
  fireEvent.submit(form!);
};
const renderForm = () =>
  render(<RetentionForm workspaceId="ws-1" days={null} forever={false} />);

beforeEach(() => {
  action.mockReset();
  action.mockResolvedValue({ error: null, saved: true });
});

describe("RetentionForm", () => {
  it("chưa có lỗi: hai ô không có aria-invalid / aria-describedby", () => {
    renderForm();
    for (const c of [
      screen.getByLabelText(/Số ngày lưu tin/),
      screen.getByLabelText(/Giữ vô thời hạn/),
    ]) {
      expect(c).not.toHaveAttribute("aria-invalid");
      expect(c).not.toHaveAttribute("aria-describedby");
    }
  });

  it("số ngày ngoài khoảng: báo ngay ở ô days, KHÔNG gọi action, ô tick không bị đánh dấu", async () => {
    renderForm();
    const days = screen.getByLabelText(/Số ngày lưu tin/);
    fireEvent.change(days, { target: { value: "0" } });
    submit(days);
    await waitFor(() =>
      expect(days).toHaveAccessibleDescription(/số nguyên 1-36500/),
    );
    expect(days).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/Giữ vô thời hạn/)).not.toHaveAttribute(
      "aria-invalid",
    );
    expect(action).not.toHaveBeenCalled();
  });

  it("hợp lệ: gọi action đúng một lần và hiện 'Đã lưu.'", async () => {
    renderForm();
    const days = screen.getByLabelText(/Số ngày lưu tin/);
    fireEvent.change(days, { target: { value: "30" } });
    submit(days);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Đã lưu."),
    );
    expect(days).not.toHaveAttribute("aria-invalid");
  });

  it("đã lưu thành công rồi gửi số ngày sai: 'Đã lưu.' biến mất, chỉ còn lỗi ô", async () => {
    renderForm();
    const days = screen.getByLabelText(/Số ngày lưu tin/);
    fireEvent.change(days, { target: { value: "30" } });
    submit(days);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Đã lưu."),
    );
    fireEvent.change(days, { target: { value: "0" } });
    submit(days);
    await waitFor(() => expect(days).toHaveAttribute("aria-invalid", "true"));
    expect(screen.queryByText("Đã lưu.")).not.toBeInTheDocument();
  });

  it("lỗi theo ô forever từ server hiện ở ô tick, ô số ngày không bị đánh dấu", async () => {
    action.mockResolvedValue({
      error: "Vui lòng sửa các trường bị đánh dấu.",
      fieldErrors: { forever: "Giá trị giữ vô thời hạn không hợp lệ" },
      saved: false,
    });
    renderForm();
    const days = screen.getByLabelText(/Số ngày lưu tin/);
    fireEvent.change(days, { target: { value: "30" } });
    submit(days);
    const forever = screen.getByLabelText(/Giữ vô thời hạn/);
    await waitFor(() =>
      expect(forever).toHaveAccessibleDescription(
        "Giá trị giữ vô thời hạn không hợp lệ",
      ),
    );
    expect(forever).toHaveAttribute("aria-invalid", "true");
    expect(days).not.toHaveAttribute("aria-invalid");
  });

  it("lỗi chung từ server (không phải chủ): hai ô chỉ được MÔ TẢ bởi lỗi, không bị đánh dấu sai", async () => {
    action.mockResolvedValue({
      error: "Chỉ chủ workspace đổi được thời hạn lưu.",
      saved: false,
    });
    renderForm();
    const days = screen.getByLabelText(/Số ngày lưu tin/);
    fireEvent.change(days, { target: { value: "30" } });
    submit(days);
    await waitFor(() =>
      expect(days).toHaveAccessibleDescription(
        "Chỉ chủ workspace đổi được thời hạn lưu.",
      ),
    );
    expect(days).not.toHaveAttribute("aria-invalid");
    expect(
      screen.getByLabelText(/Giữ vô thời hạn/),
    ).toHaveAccessibleDescription("Chỉ chủ workspace đổi được thời hạn lưu.");
    expect(screen.queryByText("Đã lưu.")).not.toBeInTheDocument();
  });

  it("server từ chối: số ngày và ô tick vừa gõ được giữ nguyên (không bị đặt lại về giá trị đã lưu)", async () => {
    action.mockResolvedValue({
      error: "Chỉ chủ workspace đổi được thời hạn lưu.",
      saved: false,
    });
    render(<RetentionForm workspaceId="ws-1" days={365} forever={false} />);
    const days = screen.getByLabelText(/Số ngày lưu tin/) as HTMLInputElement;
    const forever = screen.getByLabelText(
      /Giữ vô thời hạn/,
    ) as HTMLInputElement;
    fireEvent.change(days, { target: { value: "30" } });
    fireEvent.click(forever);
    submit(days);
    await waitFor(() =>
      expect(days).toHaveAccessibleDescription(
        "Chỉ chủ workspace đổi được thời hạn lưu.",
      ),
    );
    expect(days.value).toBe("30");
    expect(forever.checked).toBe(true);
  });

  it("lỗi theo ô từ server hiện ở ô days", async () => {
    action.mockResolvedValue({
      error: "Vui lòng sửa các trường bị đánh dấu.",
      fieldErrors: { days: "Số ngày lưu phải là số nguyên 1-36500" },
      saved: false,
    });
    renderForm();
    const days = screen.getByLabelText(/Số ngày lưu tin/);
    fireEvent.change(days, { target: { value: "30" } });
    submit(days);
    await waitFor(() =>
      expect(days).toHaveAccessibleDescription(
        "Số ngày lưu phải là số nguyên 1-36500",
      ),
    );
    expect(days).toHaveAttribute("aria-invalid", "true");
  });
});
