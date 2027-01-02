// @vitest-environment jsdom
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  AliasForm,
  DecisionBook,
  DecisionForm,
} from "@/app/app/[workspaceId]/projects/[projectId]/forms";

// FE-FORM-001 + FE-FORM-002 cho hai form ở trang dự án: schema dùng chung chặn ở client, lỗi theo từng ô,
// giữ giá trị đã gõ (kể cả <select>) khi server từ chối (D-149).
const addAlias = vi.fn();
const recordDecision = vi.fn();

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
  for (const m of [addAlias, recordDecision])
    m.mockReset().mockResolvedValue(OK);
});

describe("AliasForm", () => {
  const renderForm = () =>
    render(<AliasForm submitAction={addAlias.bind(null, "ws-1", "p1")} />);

  it("chưa có lỗi: ô không có aria-invalid / aria-describedby", () => {
    renderForm();
    const alias = screen.getByLabelText("Bí danh mới");
    expect(alias).not.toHaveAttribute("aria-invalid");
    expect(alias).not.toHaveAttribute("aria-describedby");
  });

  it("bí danh chỉ có khoảng trắng: báo ngay ở ô, KHÔNG gọi action", async () => {
    renderForm();
    const alias = screen.getByLabelText("Bí danh mới");
    type(alias, "   ");
    submit(alias);
    await waitFor(() =>
      expect(alias).toHaveAccessibleDescription("Bí danh phải dài 1-100 ký tự"),
    );
    expect(alias).toHaveAttribute("aria-invalid", "true");
    expect(addAlias).not.toHaveBeenCalled();
  });

  it("lỗi chung từ server (vd hết quyền, đạt số bí danh tối đa): ô chỉ được MÔ TẢ bởi lỗi, không bị đánh dấu sai; lời nhắn hiện; giá trị còn nguyên", async () => {
    addAlias.mockResolvedValue(ERR);
    renderForm();
    type(screen.getByLabelText("Bí danh mới"), "Hoa");
    submit(screen.getByLabelText("Bí danh mới"));
    const alias = screen.getByLabelText("Bí danh mới") as HTMLInputElement;
    await waitFor(() => expect(alias).toHaveAccessibleDescription(GENERAL));
    expect(alias).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("status")).toHaveTextContent(GENERAL);
    expect(alias.value).toBe("Hoa");
  });

  it("trùng bí danh (lỗi theo ô từ server): ô được đánh dấu và còn nguyên giá trị", async () => {
    addAlias.mockResolvedValue({
      message: "Bí danh đã trùng.",
      error: true,
      runs: 1,
      fieldErrors: { alias: "Bí danh đã trùng." },
    });
    renderForm();
    type(screen.getByLabelText("Bí danh mới"), "Hoa");
    submit(screen.getByLabelText("Bí danh mới"));
    const alias = screen.getByLabelText("Bí danh mới") as HTMLInputElement;
    await waitFor(() =>
      expect(alias).toHaveAccessibleDescription("Bí danh đã trùng."),
    );
    expect(alias).toHaveAttribute("aria-invalid", "true");
    expect(alias.value).toBe("Hoa");
  });

  it("hợp lệ: gọi action đúng một lần, hiện lời báo thành công, form trống", async () => {
    renderForm();
    const alias = screen.getByLabelText("Bí danh mới") as HTMLInputElement;
    type(alias, "Hoa");
    submit(alias);
    await waitFor(() => expect(addAlias).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Đã làm."),
    );
    expect(alias.value).toBe("");
  });
});

describe("DecisionForm", () => {
  const sources = [
    { id: "s1", label: "Nguồn 1" },
    { id: "s2", label: "Nguồn 2" },
  ];
  const active = [
    { id: "d1", label: "Quyết định 1" },
    { id: "d2", label: "Quyết định 2" },
  ];
  const renderForm = (props?: {
    sources?: typeof sources;
    active?: typeof active;
  }) =>
    render(
      <DecisionForm
        submitAction={recordDecision.bind(null, "ws-1", "p1")}
        sources={props?.sources ?? sources}
        active={props?.active ?? active}
      />,
    );
  it("chờ gắn được mã yêu cầu trước khi cho ghi quyết định", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToString(
      <DecisionForm submitAction={recordDecision} sources={[]} active={[]} />,
    );
    expect(
      within(host).getByRole("button", { name: "Ghi quyết định" }),
    ).toBeDisabled();
    renderForm();
    expect(
      screen.getByRole("button", { name: "Ghi quyết định" }),
    ).toBeEnabled();
  });

  const text = () => screen.getByLabelText("Nội dung quyết định");
  const source = () =>
    screen.getByRole("combobox", { name: "Bằng chứng nguồn" });
  const supersedes = () =>
    screen.getByRole("combobox", { name: /Thay quyết định/ });

  it("AUD-CODE-112: nhận quyết định thay thế tại chỗ và không thêm trùng khi nhận lại", async () => {
    const original = {
      id: "d1",
      text: "Bản cũ",
      status: "active" as const,
      sourceLabel: "Họp",
      sourceMissing: false,
      decidedAt: new Date(0),
    };
    const entry = {
      ...original,
      id: "d2",
      text: "Bản mới",
      decidedAt: new Date(1000),
    };
    const submitAction = vi
      .fn()
      .mockImplementation(async (previous: { runs: number }) => ({
        message: "Đã ghi",
        error: false,
        runs: previous.runs + 1,
        saved: { entry, replaces: "d1" },
      }));
    render(
      <DecisionBook
        entries={[original]}
        sources={sources}
        submitAction={submitAction}
      />,
    );
    type(supersedes(), "d1");
    type(text(), entry.text);
    submit(text());
    await screen.findByText(/đã được thay thế/);
    expect(supersedes()).not.toHaveTextContent(original.text);
    expect(supersedes()).toHaveTextContent(entry.text);
    type(text(), entry.text);
    submit(text());
    await waitFor(() => expect(submitAction).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(text()).toHaveValue(""));
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(entry.text);
    expect(items[1]).toHaveTextContent(original.text);
  });

  it("chưa có lỗi: các ô không có aria-invalid / aria-describedby", () => {
    renderForm();
    for (const c of [text(), source(), supersedes()]) {
      expect(c).not.toHaveAttribute("aria-invalid");
      expect(c).not.toHaveAttribute("aria-describedby");
    }
  });

  it("nội dung chỉ có khoảng trắng: báo ngay ở ô nội dung, KHÔNG gọi action, ô khác không bị đánh dấu", async () => {
    renderForm();
    type(text(), "   ");
    submit(text());
    await waitFor(() =>
      expect(text()).toHaveAccessibleDescription(
        "Nội dung quyết định phải dài 1-2000 ký tự",
      ),
    );
    expect(text()).toHaveAttribute("aria-invalid", "true");
    expect(source()).not.toHaveAttribute("aria-invalid");
    expect(supersedes()).not.toHaveAttribute("aria-invalid");
    expect(recordDecision).not.toHaveBeenCalled();
  });

  it("chưa có bằng chứng nguồn nào để chọn: báo ở ô nguồn, KHÔNG gọi action", async () => {
    renderForm({ sources: [] });
    type(text(), "Giữ giá");
    submit(text());
    await waitFor(() =>
      expect(source()).toHaveAccessibleDescription("Chọn bằng chứng nguồn"),
    );
    expect(source()).toHaveAttribute("aria-invalid", "true");
    expect(recordDecision).not.toHaveBeenCalled();
  });

  it("không có quyết định đang hiệu lực: không có ô thay quyết định", () => {
    renderForm({ active: [] });
    expect(
      screen.queryByRole("combobox", { name: /Thay quyết định/ }),
    ).toBeNull();
  });

  it("lỗi chung từ server: các ô chỉ được MÔ TẢ bởi lỗi, không bị đánh dấu sai", async () => {
    recordDecision.mockResolvedValue(ERR);
    renderForm();
    type(text(), "Giữ giá");
    submit(text());
    await waitFor(() => expect(text()).toHaveAccessibleDescription(GENERAL));
    for (const c of [text(), source(), supersedes()]) {
      expect(c).toHaveAccessibleDescription(GENERAL);
      expect(c).not.toHaveAttribute("aria-invalid");
    }
  });

  it("lỗi server giữ nội dung và hai <select> đã chọn (không phải lựa chọn đầu); lần gửi lại mang đúng giá trị đó", async () => {
    // React bỏ qua đổi `defaultValue` của <select> đã gắn vào trang: nếu không gắn lại, form đặt lại về lựa chọn đầu
    // và quyết định gửi lại sẽ gắn nhầm bằng chứng / thay nhầm quyết định.
    recordDecision.mockResolvedValue(ERR);
    renderForm();
    type(text(), "Giữ giá\ndòng hai");
    type(source(), "s2");
    type(supersedes(), "d2");
    submit(text());
    await waitFor(() => expect(text()).toHaveAccessibleDescription(GENERAL));
    // `key` đổi thì React gắn lại <select> mới: truy vấn lại, không đọc phần tử cũ đã bị tháo.
    expect((text() as HTMLTextAreaElement).value).toBe("Giữ giá\ndòng hai");
    expect((source() as HTMLSelectElement).value).toBe("s2");
    expect((supersedes() as HTMLSelectElement).value).toBe("d2");
    submit(text());
    await waitFor(() => expect(recordDecision).toHaveBeenCalledTimes(2));
    const sent = recordDecision.mock.calls[1]![3] as FormData;
    expect(sent.get("source")).toBe("s2");
    expect(sent.get("supersedes")).toBe("d2");
  });

  it("quyết định bị thay đã hết hiệu lực (lỗi theo ô từ server): ô thay quyết định được đánh dấu", async () => {
    recordDecision.mockResolvedValue({
      message: "Quyết định này đã bị thay thế.",
      error: true,
      runs: 1,
      fieldErrors: { supersedes: "Quyết định này đã bị thay thế." },
    });
    renderForm();
    type(text(), "Đổi giá");
    type(supersedes(), "d1");
    submit(text());
    await waitFor(() =>
      expect(supersedes()).toHaveAccessibleDescription(
        "Quyết định này đã bị thay thế.",
      ),
    );
    expect(supersedes()).toHaveAttribute("aria-invalid", "true");
    expect(text()).not.toHaveAttribute("aria-invalid");
  });

  it("hợp lệ: action nhận đúng giá trị, hiện lời báo thành công, form trống", async () => {
    renderForm();
    type(text(), "Giữ giá");
    submit(text());
    await waitFor(() => expect(recordDecision).toHaveBeenCalledTimes(1));
    const sent = recordDecision.mock.calls[0]![3] as FormData;
    expect(sent.get("text")).toBe("Giữ giá");
    expect(sent.get("source")).toBe("s1");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Đã làm."),
    );
    expect((text() as HTMLTextAreaElement).value).toBe("");
  });
});
