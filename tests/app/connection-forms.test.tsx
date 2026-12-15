// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001 + FE-FORM-002 cho ba form ở trang Kết nối: schema dùng chung chặn ở client, lỗi theo từng ô,
// id lỗi duy nhất theo từng form.
const addConnection = vi.hoisted(() => vi.fn());
const addAccount = vi.hoisted(() => vi.fn());
const setSecret = vi.hoisted(() => vi.fn());
vi.mock("@/app/app/[workspaceId]/connections/actions", () => ({
  addConnectionAction: addConnection,
  addAccountAction: addAccount,
  setWebhookSecretAction: setSecret,
}));

const { AddConnectionForm, AddAccountForm, WebhookSecretForm } =
  await import("@/app/app/[workspaceId]/connections/forms");

const submit = (el: HTMLElement) => {
  const form = (el as HTMLInputElement).form;
  expect(form).not.toBeNull();
  fireEvent.submit(form!);
};
const type = (el: HTMLElement, value: string) =>
  fireEvent.change(el, { target: { value } });
const GENERAL = "Bạn không có quyền thực hiện thao tác này.";

beforeEach(() => {
  for (const m of [addConnection, addAccount, setSecret]) {
    m.mockReset();
    m.mockResolvedValue({ error: null, ok: true });
  }
});

describe("AddConnectionForm", () => {
  const renderForm = () =>
    render(
      <AddConnectionForm
        workspaceId="ws-1"
        providers={[{ id: "demo", label: "Demo" }]}
      />,
    );

  it("chưa có lỗi: ba ô không có aria-invalid / aria-describedby", () => {
    renderForm();
    for (const c of [
      screen.getByLabelText("Nguồn dữ liệu"),
      screen.getByLabelText(/Nhãn/),
      screen.getByLabelText(/Khoá API/),
    ]) {
      expect(c).not.toHaveAttribute("aria-invalid");
      expect(c).not.toHaveAttribute("aria-describedby");
    }
  });

  it("nhãn chỉ có khoảng trắng: báo ngay ở ô nhãn, KHÔNG gọi action, các ô hợp lệ không bị đánh dấu", async () => {
    renderForm();
    const label = screen.getByLabelText(/Nhãn/);
    type(label, "   ");
    type(screen.getByLabelText(/Khoá API/), "khoa");
    submit(label);
    await waitFor(() =>
      expect(label).toHaveAccessibleDescription("Nhãn không được rỗng"),
    );
    expect(label).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/Khoá API/)).not.toHaveAttribute(
      "aria-invalid",
    );
    expect(addConnection).not.toHaveBeenCalled();
  });

  it("hợp lệ: gọi action đúng một lần và hiện 'Đã lưu.'", async () => {
    renderForm();
    type(screen.getByLabelText(/Nhãn/), "Cửa hàng");
    type(screen.getByLabelText(/Khoá API/), "khoa");
    submit(screen.getByLabelText(/Nhãn/));
    await waitFor(() => expect(addConnection).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Đã lưu."),
    );
  });

  it("lỗi chung từ server: các ô chỉ được MÔ TẢ bởi lỗi, không bị đánh dấu sai; không hiện 'Đã lưu.'", async () => {
    addConnection.mockResolvedValue({ error: GENERAL });
    renderForm();
    type(screen.getByLabelText(/Nhãn/), "Cửa hàng");
    type(screen.getByLabelText(/Khoá API/), "khoa");
    submit(screen.getByLabelText(/Nhãn/));
    const label = screen.getByLabelText(/Nhãn/);
    await waitFor(() => expect(label).toHaveAccessibleDescription(GENERAL));
    for (const c of [
      screen.getByLabelText("Nguồn dữ liệu"),
      label,
      screen.getByLabelText(/Khoá API/),
    ]) {
      expect(c).not.toHaveAttribute("aria-invalid");
      expect(c).toHaveAccessibleDescription(expect.stringContaining(GENERAL));
    }
    expect(screen.queryByText("Đã lưu.")).not.toBeInTheDocument();
  });

  it("lỗi theo ô từ server hiện ở đúng ô", async () => {
    addConnection.mockResolvedValue({
      error: "Vui lòng sửa các trường bị đánh dấu.",
      fieldErrors: { credentials: "Khoá không được rỗng" },
    });
    renderForm();
    type(screen.getByLabelText(/Nhãn/), "Cửa hàng");
    type(screen.getByLabelText(/Khoá API/), "khoa");
    submit(screen.getByLabelText(/Nhãn/));
    const key = screen.getByLabelText(/Khoá API/);
    await waitFor(() =>
      expect(key).toHaveAccessibleDescription(
        expect.stringContaining("Khoá không được rỗng"),
      ),
    );
    expect(key).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/Nhãn/)).not.toHaveAttribute("aria-invalid");
  });
});

describe("WebhookSecretForm", () => {
  it("secret có khoảng trắng: báo ngay ở ô, KHÔNG gọi action", async () => {
    render(<WebhookSecretForm workspaceId="ws-1" connectionId="c1" />);
    const secret = screen.getByLabelText(/Secret webhook/);
    type(secret, `${"s".repeat(20)} x`);
    submit(secret);
    await waitFor(() =>
      expect(secret).toHaveAccessibleDescription(
        expect.stringContaining("16-256"),
      ),
    );
    expect(secret).toHaveAttribute("aria-invalid", "true");
    expect(setSecret).not.toHaveBeenCalled();
  });

  it("hợp lệ: action nhận secret nguyên văn", async () => {
    render(<WebhookSecretForm workspaceId="ws-1" connectionId="c1" />);
    const secret = screen.getByLabelText(/Secret webhook/);
    type(secret, "s".repeat(20));
    submit(secret);
    await waitFor(() => expect(setSecret).toHaveBeenCalledTimes(1));
    const fd = setSecret.mock.calls[0]![3] as FormData;
    expect(fd.get("secret")).toBe("s".repeat(20));
  });
});

describe("AddAccountForm", () => {
  const two = () =>
    render(
      <>
        <AddAccountForm
          workspaceId="ws-1"
          connectionId="c1"
          platforms={["facebook"]}
        />
        <AddAccountForm
          workspaceId="ws-1"
          connectionId="c2"
          platforms={["facebook"]}
        />
      </>,
    );

  it("hai form cùng loại: lỗi của form A không làm form B bị mô tả/đánh dấu theo (id duy nhất theo form)", async () => {
    two();
    const names = screen.getAllByLabelText(
      "Tên hiển thị",
    ) as HTMLInputElement[];
    const ids = screen.getAllByLabelText(/Mã tài khoản/) as HTMLInputElement[];
    expect(names).toHaveLength(2);
    type(ids[0]!, "1");
    type(names[0]!, "   ");
    submit(names[0]!);
    await waitFor(() =>
      expect(names[0]).toHaveAccessibleDescription(
        expect.stringContaining("Tên hiển thị phải dài 1-200"),
      ),
    );
    // Nếu hai form dùng chung id, ô của B sẽ được mô tả bởi thông điệp của A dù B chưa gửi.
    expect(names[1]).not.toHaveAttribute("aria-invalid");
    expect(names[1]).not.toHaveAttribute("aria-describedby");
    // gửi B cũng sai: hai ô mô tả trỏ hai phần tử khác nhau
    type(ids[1]!, "2");
    type(names[1]!, "   ");
    submit(names[1]!);
    await waitFor(() =>
      expect(names[1]).toHaveAttribute("aria-invalid", "true"),
    );
    expect(names[0]!.getAttribute("aria-describedby")).not.toBe(
      names[1]!.getAttribute("aria-describedby"),
    );
    expect(addAccount).not.toHaveBeenCalled();
  });

  it("hợp lệ: gọi action với đúng form đã gửi", async () => {
    two();
    const names = screen.getAllByLabelText(
      "Tên hiển thị",
    ) as HTMLInputElement[];
    const ids = screen.getAllByLabelText(/Mã tài khoản/) as HTMLInputElement[];
    type(ids[1]!, "999");
    type(names[1]!, "Trang B");
    submit(names[1]!);
    await waitFor(() => expect(addAccount).toHaveBeenCalledTimes(1));
    // (workspaceId, connectionId, prev, form): connectionId chứng minh action của ĐÚNG form được gọi
    expect(addAccount.mock.calls[0]![1]).toBe("c2");
    const fd = addAccount.mock.calls[0]![3] as FormData;
    expect(fd.get("externalId")).toBe("999");
    expect(fd.get("displayName")).toBe("Trang B");
  });
});
