// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  AddConnectionForm,
  AddAccountForm,
  WebhookSecretForm,
} from "@/app/app/[workspaceId]/connections/forms";

// FE-FORM-001 + FE-FORM-002 cho ba form ở trang Kết nối: schema dùng chung chặn ở client, lỗi theo từng ô,
// id lỗi duy nhất theo từng form.
const addConnection = vi.fn();
const addAccount = vi.fn();
const setSecret = vi.fn();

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
        submitAction={addConnection.bind(null, "ws-1")}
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

describe("lỗi chung từ server mô tả MỌI ô của cả ba form, không đánh dấu sai (FE-FORM-002)", () => {
  const cases: Array<
    [string, () => ReturnType<typeof render>, typeof addConnection, number]
  > = [
    [
      "AddConnectionForm",
      () =>
        render(
          <AddConnectionForm
            submitAction={addConnection.bind(null, "ws-1")}
            providers={[{ id: "demo", label: "Demo" }]}
          />,
        ),
      addConnection,
      3,
    ],
    [
      "WebhookSecretForm",
      () =>
        render(
          <WebhookSecretForm
            submitAction={setSecret.bind(null, "ws-1", "c1")}
          />,
        ),
      setSecret,
      1,
    ],
    [
      "AddAccountForm",
      () =>
        render(
          <AddAccountForm
            submitAction={addAccount.bind(null, "ws-1", "c1")}
            platforms={["facebook"]}
          />,
        ),
      addAccount,
      3,
    ],
  ];

  it.each(cases)("%s", async (_name, make, action, count) => {
    action.mockResolvedValue({ error: GENERAL });
    make();
    // Truy vấn lại sau khi gửi: <select> được gắn lại (key đổi) để nhận giá trị đã chọn.
    const controlsNow = () =>
      screen
        .getAllByLabelText(/.+/)
        .filter(
          (el): el is HTMLInputElement | HTMLSelectElement =>
            el instanceof HTMLInputElement || el instanceof HTMLSelectElement,
        );
    expect(controlsNow()).toHaveLength(count);
    // điền mọi ô để qua kiểm client rồi gửi
    for (const c of controlsNow())
      if (c instanceof HTMLInputElement) type(c, "s".repeat(20));
    submit(controlsNow()[0]!);
    await waitFor(() =>
      expect(controlsNow()[0]).toHaveAccessibleDescription(GENERAL),
    );
    expect(controlsNow()).toHaveLength(count);
    for (const c of controlsNow()) {
      expect(c).not.toHaveAttribute("aria-invalid");
      expect(c).toHaveAccessibleDescription(expect.stringContaining(GENERAL));
    }
  });
});

describe("giữ giá trị đã gõ khi server từ chối (React đặt lại form khi action xong)", () => {
  it("AddConnectionForm: nhãn còn nguyên, khoá API (mật khẩu) bị xoá; lưu thành công thì form trống", async () => {
    addConnection.mockResolvedValue({ error: GENERAL });
    render(
      <AddConnectionForm
        submitAction={addConnection.bind(null, "ws-1")}
        providers={[{ id: "demo", label: "Demo" }]}
      />,
    );
    const label = screen.getByLabelText(/Nhãn/) as HTMLInputElement;
    const key = screen.getByLabelText(/Khoá API/) as HTMLInputElement;
    type(label, "Cửa hàng");
    type(key, "khoa-bi-mat");
    submit(label);
    await waitFor(() => expect(label).toHaveAccessibleDescription(GENERAL));
    expect(label.value).toBe("Cửa hàng");
    expect(key.value).toBe("");

    addConnection.mockResolvedValue({ error: null, ok: true });
    type(key, "khoa-bi-mat");
    submit(label);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Đã lưu."),
    );
    expect(label.value).toBe("");
  });

  it("<select> nhiều lựa chọn: nguồn/nền tảng đã chọn (không phải lựa chọn đầu) còn nguyên sau lỗi server, và lần gửi lại mang đúng giá trị đó", async () => {
    // React bỏ qua đổi `defaultValue` của <select> đã gắn vào trang: nếu không gắn lại, form đặt lại về lựa chọn đầu
    // và người dùng chỉ sửa ô nhập rồi gửi lại sẽ thêm sai nền tảng/nguồn.
    addAccount.mockResolvedValue({ error: GENERAL });
    render(
      <AddAccountForm
        submitAction={addAccount.bind(null, "ws-1", "c1")}
        platforms={["facebook", "instagram", "threads"]}
      />,
    );
    const platform = screen.getByLabelText("Nền tảng") as HTMLSelectElement;
    const id = screen.getByLabelText(/Mã tài khoản/) as HTMLInputElement;
    type(platform, "instagram");
    type(id, "page-1");
    type(screen.getByLabelText("Tên hiển thị"), "Trang Một");
    submit(id);
    await waitFor(() => expect(id).toHaveAccessibleDescription(GENERAL));
    expect(platform.value).toBe("instagram");
    type(id, "page-2");
    submit(id);
    await waitFor(() => expect(addAccount).toHaveBeenCalledTimes(2));
    expect((addAccount.mock.calls[1]![3] as FormData).get("platform")).toBe(
      "instagram",
    );
  });

  it("AddConnectionForm: nguồn dữ liệu đã chọn còn nguyên sau lỗi server", async () => {
    addConnection.mockResolvedValue({ error: GENERAL });
    render(
      <AddConnectionForm
        submitAction={addConnection.bind(null, "ws-1")}
        providers={[
          { id: "demo", label: "Demo" },
          { id: "socialapi", label: "SocialAPI" },
        ]}
      />,
    );
    const label = screen.getByLabelText(/Nhãn/);
    type(screen.getByLabelText("Nguồn dữ liệu"), "socialapi");
    type(label, "Shop");
    type(screen.getByLabelText(/Khoá API/), "khoa");
    submit(label);
    await waitFor(() => expect(label).toHaveAccessibleDescription(GENERAL));
    // `key` đổi thì React gắn lại một <select> mới: phải truy vấn lại, không đọc phần tử cũ đã bị tháo.
    expect(
      (screen.getByLabelText("Nguồn dữ liệu") as HTMLSelectElement).value,
    ).toBe("socialapi");
  });

  it("lỗi client rồi sửa rồi lỗi server: nguồn dữ liệu đã chọn (không phải lựa chọn đầu) và nhãn còn nguyên", async () => {
    addConnection.mockResolvedValue({ error: GENERAL });
    render(
      <AddConnectionForm
        submitAction={addConnection.bind(null, "ws-1")}
        providers={[
          { id: "demo", label: "Demo" },
          { id: "socialapi", label: "SocialAPI" },
        ]}
      />,
    );
    const label = screen.getByLabelText(/Nhãn/);
    type(screen.getByLabelText("Nguồn dữ liệu"), "socialapi");
    type(label, "   ");
    type(screen.getByLabelText(/Khoá API/), "khoa");
    submit(label);
    await waitFor(() => expect(label).toHaveAttribute("aria-invalid", "true"));
    expect(addConnection).not.toHaveBeenCalled();
    type(label, "Shop");
    submit(label);
    await waitFor(() => expect(addConnection).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(label).toHaveAccessibleDescription(GENERAL));
    expect(
      (screen.getByLabelText("Nguồn dữ liệu") as HTMLSelectElement).value,
    ).toBe("socialapi");
    expect((screen.getByLabelText(/Nhãn/) as HTMLInputElement).value).toBe(
      "Shop",
    );
  });

  it("AddAccountForm: mã và tên còn nguyên sau lỗi server", async () => {
    addAccount.mockResolvedValue({ error: GENERAL });
    render(
      <AddAccountForm
        submitAction={addAccount.bind(null, "ws-1", "c1")}
        platforms={["facebook"]}
      />,
    );
    const id = screen.getByLabelText(/Mã tài khoản/) as HTMLInputElement;
    const name = screen.getByLabelText("Tên hiển thị") as HTMLInputElement;
    type(id, "page-1");
    type(name, "Trang Một");
    submit(id);
    await waitFor(() => expect(id).toHaveAccessibleDescription(GENERAL));
    expect(id.value).toBe("page-1");
    expect(name.value).toBe("Trang Một");
  });
});

describe("'Đã lưu.' chỉ hiện khi không còn lỗi client", () => {
  it("lưu thành công rồi gửi nhãn sai: 'Đã lưu.' biến mất, chỉ còn lỗi ô", async () => {
    render(
      <AddConnectionForm
        submitAction={addConnection.bind(null, "ws-1")}
        providers={[{ id: "demo", label: "Demo" }]}
      />,
    );
    const label = screen.getByLabelText(/Nhãn/);
    type(label, "Cửa hàng");
    type(screen.getByLabelText(/Khoá API/), "khoa");
    submit(label);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Đã lưu."),
    );
    type(label, "   ");
    type(screen.getByLabelText(/Khoá API/), "khoa");
    submit(label);
    await waitFor(() => expect(label).toHaveAttribute("aria-invalid", "true"));
    expect(screen.queryByText("Đã lưu.")).not.toBeInTheDocument();
  });
});

describe("WebhookSecretForm", () => {
  it("secret có khoảng trắng: báo ngay ở ô, KHÔNG gọi action", async () => {
    render(
      <WebhookSecretForm submitAction={setSecret.bind(null, "ws-1", "c1")} />,
    );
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
    render(
      <WebhookSecretForm submitAction={setSecret.bind(null, "ws-1", "c1")} />,
    );
    const secret = screen.getByLabelText(/Secret webhook/);
    type(secret, "s".repeat(20));
    submit(secret);
    await waitFor(() => expect(setSecret).toHaveBeenCalledTimes(1));
    const fd = setSecret.mock.calls[0]![3] as FormData;
    expect(fd.get("secret")).toBe("s".repeat(20));
  });

  it("lưu thành công hiện 'Đã lưu.'; lưu lần nữa vẫn hiện lại (ok → ok)", async () => {
    render(
      <WebhookSecretForm submitAction={setSecret.bind(null, "ws-1", "c1")} />,
    );
    const secret = screen.getByLabelText(/Secret webhook/);
    type(secret, "s".repeat(20));
    submit(secret);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Đã lưu."),
    );
    type(secret, "t".repeat(20));
    submit(secret);
    await waitFor(() => expect(setSecret).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Đã lưu."),
    );
  });
});

describe("AddAccountForm", () => {
  const two = () =>
    render(
      <>
        <AddAccountForm
          submitAction={addAccount.bind(null, "ws-1", "c1")}
          platforms={["facebook"]}
        />
        <AddAccountForm
          submitAction={addAccount.bind(null, "ws-1", "c2")}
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
    // Mỗi form có state lỗi riêng nên B chưa gửi thì chưa có lỗi nào (việc id KHÔNG trùng giữa hai form được
    // khẳng định ở assert cuối, sau khi cả hai cùng có lỗi).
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

  it("lưu thành công hiện 'Đã lưu.' và để form trống", async () => {
    render(
      <AddAccountForm
        submitAction={addAccount.bind(null, "ws-1", "c1")}
        platforms={["facebook"]}
      />,
    );
    const id = screen.getByLabelText(/Mã tài khoản/) as HTMLInputElement;
    type(id, "page-1");
    type(screen.getByLabelText("Tên hiển thị"), "Trang Một");
    submit(id);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Đã lưu."),
    );
    expect(id.value).toBe("");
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
