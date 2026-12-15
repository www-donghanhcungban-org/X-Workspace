// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001 + FE-FORM-002 cho form tạo workspace: schema dùng chung chặn ở client (không gọi action) và
// server action trả lỗi theo từng trường; ô nhập được mô tả bởi đúng thông điệp.
const action = vi.hoisted(() => vi.fn());
vi.mock("@/app/app/actions", () => ({ createWorkspaceAction: action }));

const { CreateWorkspaceForm } = await import("@/app/app/create-workspace-form");

const submit = (el: HTMLElement) => {
  const form = (el as HTMLInputElement).form;
  expect(form).not.toBeNull();
  fireEvent.submit(form!);
};

beforeEach(() => {
  action.mockReset();
  action.mockResolvedValue({ error: null });
});

describe("CreateWorkspaceForm — schema dùng chung ở client", () => {
  it("tên chỉ có khoảng trắng: báo lỗi ngay ở ô tên và KHÔNG gọi action", async () => {
    render(<CreateWorkspaceForm />);
    const name = screen.getByLabelText(/Tên workspace/);
    fireEvent.change(name, { target: { value: "   " } });
    submit(name);
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription(
        "Tên workspace không được để trống",
      ),
    );
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(action).not.toHaveBeenCalled();
  });

  it("tên hợp lệ: gọi action đúng một lần, ô không có lỗi", async () => {
    render(<CreateWorkspaceForm />);
    const name = screen.getByLabelText(/Tên workspace/);
    fireEvent.change(name, { target: { value: "Cửa hàng An" } });
    submit(name);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(name).not.toHaveAttribute("aria-invalid");
    expect(name).not.toHaveAttribute("aria-describedby");
  });

  it("lỗi client biến mất sau khi sửa và gửi lại đúng", async () => {
    render(<CreateWorkspaceForm />);
    const name = screen.getByLabelText(/Tên workspace/);
    fireEvent.change(name, { target: { value: " " } });
    submit(name);
    await waitFor(() => expect(name).toHaveAttribute("aria-invalid", "true"));
    fireEvent.change(name, { target: { value: "Hợp lệ" } });
    submit(name);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(name).not.toHaveAttribute("aria-invalid");
  });
});

describe("CreateWorkspaceForm — kết quả từ server", () => {
  it("lỗi theo trường từ server hiện ở ô tên", async () => {
    action.mockResolvedValue({
      error: "Vui lòng sửa các trường bị đánh dấu.",
      fieldErrors: { name: "Tên workspace tối đa 100 ký tự" },
    });
    render(<CreateWorkspaceForm />);
    const name = screen.getByLabelText(/Tên workspace/);
    fireEvent.change(name, { target: { value: "Tên hợp lệ ở client" } });
    submit(name);
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription(
        "Tên workspace tối đa 100 ký tự",
      ),
    );
    expect(name).toHaveAttribute("aria-invalid", "true");
  });

  it("lỗi chung (vd quá giới hạn workspace) vẫn gắn vào ô và không thành lỗi theo trường", async () => {
    action.mockResolvedValue({ error: "Đã đạt giới hạn 20 workspace" });
    render(<CreateWorkspaceForm />);
    const name = screen.getByLabelText(/Tên workspace/);
    fireEvent.change(name, { target: { value: "Cái thứ 21" } });
    submit(name);
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription("Đã đạt giới hạn 20 workspace"),
    );
    expect(name).toHaveAttribute("aria-invalid", "true");
  });
});
