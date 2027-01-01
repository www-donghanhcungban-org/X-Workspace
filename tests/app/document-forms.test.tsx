// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001 + FE-FORM-002 cho ba form ở trang Tài liệu: schema dùng chung chặn ở client, lỗi theo từng ô,
// id lỗi duy nhất theo từng form, giữ giá trị đã gõ khi server từ chối (D-149).
const importDoc = vi.hoisted(() => vi.fn());
const createProject = vi.hoisted(() => vi.fn());
const addAlias = vi.hoisted(() => vi.fn());
vi.mock("@/app/app/[workspaceId]/documents/actions", () => ({
  importDocumentAction: importDoc,
  createProjectAction: createProject,
  addAliasAction: addAlias,
  removeAliasAction: vi.fn(),
}));

const { ImportForm, ProjectForm, AliasForm } =
  await import("@/app/app/[workspaceId]/documents/forms");

const submit = (el: HTMLElement) => {
  const form = (el as HTMLInputElement).form;
  expect(form).not.toBeNull();
  fireEvent.submit(form!);
};
const type = (el: HTMLElement, value: string) =>
  fireEvent.change(el, { target: { value } });
const GENERAL = "Bạn không có quyền thực hiện thao tác này.";
const OK = { message: "Đã làm.", error: false, runs: 1 };
const ERR = { message: GENERAL, error: true, runs: 1 };

beforeEach(() => {
  for (const m of [importDoc, createProject, addAlias])
    m.mockReset().mockResolvedValue(OK);
});

describe("ImportForm", () => {
  const renderForm = () => render(<ImportForm workspaceId="ws-1" />);

  it("chưa có lỗi: hai ô không có aria-invalid / aria-describedby", () => {
    renderForm();
    for (const c of [
      screen.getByLabelText("Tiêu đề"),
      screen.getByLabelText("Nội dung"),
    ]) {
      expect(c).not.toHaveAttribute("aria-invalid");
      expect(c).not.toHaveAttribute("aria-describedby");
    }
  });

  it("tiêu đề chỉ có khoảng trắng: báo ngay ở ô tiêu đề, KHÔNG gọi action, ô nội dung không bị đánh dấu", async () => {
    renderForm();
    const title = screen.getByLabelText("Tiêu đề");
    type(title, "   ");
    type(screen.getByLabelText("Nội dung"), "Nội dung");
    submit(title);
    await waitFor(() =>
      expect(title).toHaveAccessibleDescription("Tiêu đề phải dài 1-200 ký tự"),
    );
    expect(title).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Nội dung")).not.toHaveAttribute(
      "aria-invalid",
    );
    expect(importDoc).not.toHaveBeenCalled();
  });

  it("hợp lệ: gọi action một lần, hiện lời báo thành công, form trống", async () => {
    renderForm();
    const title = screen.getByLabelText("Tiêu đề") as HTMLInputElement;
    type(title, "Chính sách");
    type(screen.getByLabelText("Nội dung"), "Đổi trả bảy ngày");
    submit(title);
    await waitFor(() => expect(importDoc).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Đã làm."),
    );
    expect(title.value).toBe("");
  });

  it("thành công rồi gửi sai ở client: lời báo thành công cũ biến mất, không đứng cạnh lỗi", async () => {
    renderForm();
    type(screen.getByLabelText("Tiêu đề"), "Chính sách");
    type(screen.getByLabelText("Nội dung"), "Đổi trả bảy ngày");
    submit(screen.getByLabelText("Tiêu đề"));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Đã làm."),
    );
    type(screen.getByLabelText("Tiêu đề"), "   ");
    type(screen.getByLabelText("Nội dung"), "C");
    submit(screen.getByLabelText("Tiêu đề"));
    await waitFor(() =>
      expect(screen.getByLabelText("Tiêu đề")).toHaveAttribute(
        "aria-invalid",
        "true",
      ),
    );
    expect(screen.queryByText("Đã làm.")).toBeNull();
    expect(importDoc).toHaveBeenCalledTimes(1);
  });

  it("lỗi chung từ server: hai ô chỉ được MÔ TẢ bởi lỗi, không bị đánh dấu sai; giá trị đã gõ còn nguyên", async () => {
    importDoc.mockResolvedValue(ERR);
    renderForm();
    const title = screen.getByLabelText("Tiêu đề") as HTMLInputElement;
    const content = screen.getByLabelText("Nội dung") as HTMLTextAreaElement;
    type(title, "Chính sách");
    type(content, "Đổi trả bảy ngày");
    submit(title);
    await waitFor(() => expect(title).toHaveAccessibleDescription(GENERAL));
    expect(content).toHaveAccessibleDescription(GENERAL);
    expect(title).not.toHaveAttribute("aria-invalid");
    expect(content).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("status")).toHaveTextContent(GENERAL);
    expect(title.value).toBe("Chính sách");
    expect(content.value).toBe("Đổi trả bảy ngày");
  });

  it("chờ phản hồi thì khoá chữ đang gửi, mất kết nối thì cho sửa tiếp", async () => {
    const request = Promise.withResolvers<typeof OK>();
    importDoc.mockReturnValueOnce(request.promise);
    renderForm();
    const title = screen.getByLabelText("Tiêu đề");
    const content = screen.getByLabelText("Nội dung");
    type(title, "Chính sách");
    type(content, "Nội dung cũ");
    submit(title);
    await waitFor(() => expect(title).toHaveAttribute("readonly"));
    expect(content).toHaveAttribute("readonly");
    expect(screen.getByRole("button")).toBeDisabled();

    request.reject(new TypeError("Failed to fetch"));
    await waitFor(() =>
      expect(title).toHaveAccessibleDescription(/Mất kết nối/),
    );
    expect(title).not.toHaveAttribute("readonly");
    expect(content).not.toHaveAttribute("readonly");
    expect(content).toHaveValue("Nội dung cũ");
    type(content, "Nội dung mới");
    submit(title);
    await waitFor(() => expect(importDoc).toHaveBeenCalledTimes(2));
    expect((importDoc.mock.calls[1]![2] as FormData).get("content")).toBe(
      "Nội dung mới",
    );
    await waitFor(() => expect(content).toHaveValue(""));
  });

  it("lỗi theo ô từ server hiện ở đúng ô nội dung", async () => {
    importDoc.mockResolvedValue({
      message: "Vui lòng sửa các trường bị đánh dấu.",
      error: true,
      runs: 1,
      fieldErrors: { content: "Nội dung vượt trần 5242880 byte" },
    });
    renderForm();
    type(screen.getByLabelText("Tiêu đề"), "T");
    type(screen.getByLabelText("Nội dung"), "C");
    submit(screen.getByLabelText("Tiêu đề"));
    const content = screen.getByLabelText("Nội dung");
    await waitFor(() =>
      expect(content).toHaveAccessibleDescription(
        "Nội dung vượt trần 5242880 byte",
      ),
    );
    expect(content).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Tiêu đề")).not.toHaveAttribute(
      "aria-invalid",
    );
  });
});

describe("ProjectForm", () => {
  it("giữ khoá khi mất phản hồi và đổi sau thành công", async () => {
    createProject
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValue({ ...OK, runs: 2 });
    render(<ProjectForm workspaceId="ws-1" />);
    const name = screen.getByLabelText("Tên dự án");
    const key = (i: number) => createProject.mock.calls[i]![2].get("requestId");
    type(name, "Shop");
    submit(name);
    await screen.findByText(/Gửi lại nguyên nội dung/);
    expect(key(0)).toBeTruthy();
    submit(name);
    await screen.findByText(OK.message);
    expect(key(1)).toBe(key(0));
    type(name, "Shop");
    submit(name);
    await waitFor(() => expect(createProject).toHaveBeenCalledTimes(3));
    expect(key(2)).not.toBe(key(0));
  });

  it("tên chỉ có khoảng trắng: báo ngay ở ô, KHÔNG gọi action", async () => {
    render(<ProjectForm workspaceId="ws-1" />);
    const name = screen.getByLabelText("Tên dự án");
    type(name, "   ");
    submit(name);
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription(
        "Tên dự án phải dài 1-100 ký tự",
      ),
    );
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(createProject).not.toHaveBeenCalled();
  });

  it("trùng tên (lỗi theo ô từ server): ô tên được đánh dấu và còn nguyên giá trị", async () => {
    createProject.mockResolvedValue({
      message: "Tên đã trùng với một dự án hoặc bí danh khác trong workspace.",
      error: true,
      runs: 1,
      fieldErrors: {
        name: "Tên đã trùng với một dự án hoặc bí danh khác trong workspace.",
      },
    });
    render(<ProjectForm workspaceId="ws-1" />);
    const name = screen.getByLabelText("Tên dự án") as HTMLInputElement;
    type(name, "Cửa hàng Hoa");
    submit(name);
    await waitFor(() => expect(name).toHaveAttribute("aria-invalid", "true"));
    expect(name).toHaveAccessibleDescription(
      "Tên đã trùng với một dự án hoặc bí danh khác trong workspace.",
    );
    expect(name.value).toBe("Cửa hàng Hoa");
  });
});

describe("AliasForm", () => {
  const two = () =>
    render(
      <>
        <AliasForm workspaceId="ws-1" projectId="p1" projectName="Hoa" />
        <AliasForm workspaceId="ws-1" projectId="p2" projectName="Lan" />
      </>,
    );

  it("hai form cùng loại: lỗi của form A không làm form B bị mô tả/đánh dấu theo; id lỗi khác nhau", async () => {
    two();
    const a = screen.getByLabelText("Bí danh cho Hoa");
    const b = screen.getByLabelText("Bí danh cho Lan");
    type(a, "   ");
    submit(a);
    await waitFor(() => expect(a).toHaveAttribute("aria-invalid", "true"));
    expect(b).not.toHaveAttribute("aria-invalid");
    expect(b).not.toHaveAttribute("aria-describedby");
    type(b, "   ");
    submit(b);
    await waitFor(() => expect(b).toHaveAttribute("aria-invalid", "true"));
    expect(a.getAttribute("aria-describedby")).not.toBe(
      b.getAttribute("aria-describedby"),
    );
    expect(addAlias).not.toHaveBeenCalled();
  });

  it("hợp lệ: action của ĐÚNG dự án được gọi với bí danh đã gõ", async () => {
    two();
    const b = screen.getByLabelText("Bí danh cho Lan");
    type(b, "Lan Hồ Điệp");
    submit(b);
    await waitFor(() => expect(addAlias).toHaveBeenCalledTimes(1));
    // (workspaceId, projectId, prev, form): projectId chứng minh action của đúng form được gọi
    expect(addAlias.mock.calls[0]![1]).toBe("p2");
    expect((addAlias.mock.calls[0]![3] as FormData).get("alias")).toBe(
      "Lan Hồ Điệp",
    );
  });
});
