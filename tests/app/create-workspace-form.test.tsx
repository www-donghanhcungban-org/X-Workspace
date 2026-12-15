// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001 + FE-FORM-002 cho form tạo workspace: schema dùng chung chặn ở client (không gọi action, không
// đặt lại form) và server action trả lỗi theo từng trường; ô nhập được mô tả bởi đúng thông điệp.
const action = vi.hoisted(() => vi.fn());
vi.mock("@/app/app/actions", () => ({ createWorkspaceAction: action }));

const { CreateWorkspaceForm } = await import("@/app/app/create-workspace-form");

const submit = (el: HTMLElement) => {
  const form = (el as HTMLInputElement).form;
  expect(form).not.toBeNull();
  fireEvent.submit(form!);
};
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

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

  it("sai ở client thì nội dung đã gõ được giữ nguyên (form không bị đặt lại)", async () => {
    render(<CreateWorkspaceForm />);
    const name = screen.getByLabelText(/Tên workspace/);
    const typed = "  ";
    fireEvent.change(name, { target: { value: typed } });
    submit(name);
    await waitFor(() => expect(name).toHaveAttribute("aria-invalid", "true"));
    // đợi thêm một nhịp: nếu React đặt lại form thì giá trị đã về rỗng
    await delay(20);
    expect(name).toHaveValue(typed);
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

  it("sửa đúng rồi gửi lại: lỗi client biến mất NGAY, kể cả khi server còn đang xử lý", async () => {
    // server chậm: nếu lỗi client cũ chỉ biến mất khi server trả về thì kiểm ngay dưới đây sẽ đỏ
    action.mockImplementation(async () => {
      await delay(80);
      return { error: null };
    });
    render(<CreateWorkspaceForm />);
    const name = screen.getByLabelText(/Tên workspace/);
    fireEvent.change(name, { target: { value: " " } });
    submit(name);
    await waitFor(() => expect(name).toHaveAttribute("aria-invalid", "true"));
    fireEvent.change(name, { target: { value: "Hợp lệ" } });
    submit(name);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(name).not.toHaveAttribute("aria-invalid");
    expect(name).not.toHaveAccessibleDescription(/không được để trống/);
    await delay(120);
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

  it("lỗi chung (vd quá giới hạn workspace): ô chỉ được MÔ TẢ bởi lỗi, không bị đánh dấu sai", async () => {
    action.mockResolvedValue({ error: "Mỗi người tối đa 20 workspace" });
    render(<CreateWorkspaceForm />);
    const name = screen.getByLabelText(/Tên workspace/);
    fireEvent.change(name, { target: { value: "Cái thứ 21" } });
    submit(name);
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription("Mỗi người tối đa 20 workspace"),
    );
    // tên hợp lệ nên ô không "invalid"
    expect(name).not.toHaveAttribute("aria-invalid");
    // React đặt lại form khi action xong kể cả khi trả lỗi: tên vừa gõ vẫn còn để người dùng sửa/thử lại
    expect((name as HTMLInputElement).value).toBe("Cái thứ 21");
  });

  it("trong lúc server xử lý lần gửi mới, lỗi server của lần trước không hiện lại", async () => {
    action.mockResolvedValueOnce({
      error: "Vui lòng sửa các trường bị đánh dấu.",
      fieldErrors: { name: "Lỗi lần trước" },
    });
    render(<CreateWorkspaceForm />);
    const name = screen.getByLabelText(/Tên workspace/);
    fireEvent.change(name, { target: { value: "Lần một" } });
    submit(name);
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription("Lỗi lần trước"),
    );
    // lần hai: server chậm
    action.mockImplementationOnce(async () => {
      await delay(80);
      return { error: null };
    });
    fireEvent.change(name, { target: { value: "Lần hai" } });
    submit(name);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect(name).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText("Lỗi lần trước")).not.toBeInTheDocument();
    await delay(120);
  });

  it("lỗi cấp form từ server (fieldErrors rỗng) vẫn hiện, không bị nuốt", async () => {
    // fieldErrors RỖNG (không phải undefined): đúng hình dạng làm lỗi #156 bị nuốt ở form cũ
    action.mockResolvedValue({
      error: "Hai ô phải giống nhau",
      formError: "Hai ô phải giống nhau",
      fieldErrors: {},
    });
    render(<CreateWorkspaceForm />);
    const name = screen.getByLabelText(/Tên workspace/);
    fireEvent.change(name, { target: { value: "Tên" } });
    submit(name);
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription("Hai ô phải giống nhau"),
    );
    expect(name).not.toHaveAttribute("aria-invalid");
  });

  it("lỗi client được ưu tiên hơn lỗi server cũ, và lỗi server cũ không hiện cùng lúc", async () => {
    action.mockResolvedValue({
      error: "Vui lòng sửa các trường bị đánh dấu.",
      fieldErrors: { name: "Lỗi cũ từ server" },
    });
    render(<CreateWorkspaceForm />);
    const name = screen.getByLabelText(/Tên workspace/);
    fireEvent.change(name, { target: { value: "Hợp lệ" } });
    submit(name);
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription("Lỗi cũ từ server"),
    );
    fireEvent.change(name, { target: { value: "  " } });
    submit(name);
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription(
        "Tên workspace không được để trống",
      ),
    );
    expect(screen.queryByText("Lỗi cũ từ server")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Vui lòng sửa các trường bị đánh dấu."),
    ).not.toBeInTheDocument();
  });
});
