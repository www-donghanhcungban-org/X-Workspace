// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001 + FE-FORM-002 cho form soạn/sửa nháp: schema dùng chung chặn ở client, lỗi theo ô, và GIỮ chữ đang soạn
// khi server từ chối (vd nháp vừa bị người khác sửa) thay vì quay về nội dung nháp đã lưu (D-149).
const saveDraft = vi.hoisted(() => vi.fn());
const proposeDraft = vi.hoisted(() => vi.fn());
vi.mock("@/app/app/[workspaceId]/conversations/actions", () => ({
  saveDraftAction: saveDraft,
  cancelActionAction: vi.fn(),
  discardDraftAction: vi.fn(),
  proposeDraftAction: proposeDraft,
  requestSendAction: vi.fn(),
  resolveUnknownAction: vi.fn(),
}));

const { DraftEditor, NewReply, OpenReply, ResolveButtons } =
  await import("@/app/app/[workspaceId]/conversations/[conversationId]/forms");

const submit = (el: HTMLElement) => {
  const form = (el as HTMLTextAreaElement).form;
  expect(form).not.toBeNull();
  fireEvent.submit(form!);
};
const type = (el: HTMLElement, value: string) =>
  fireEvent.change(el, { target: { value } });
const GENERAL = "Nháp vừa được người khác sửa. Tải lại rồi sửa tiếp.";
const OK = { message: "Đã lưu nháp.", error: false, runs: 1 };
const ERR = { message: GENERAL, error: true, runs: 1 };

beforeEach(() => {
  saveDraft.mockReset().mockResolvedValue(OK);
});

describe("DraftEditor", () => {
  const renderNew = () =>
    render(
      <DraftEditor workspaceId="ws-1" conversationId="cv1" draft={null} />,
    );
  const renderExisting = () =>
    render(
      <DraftEditor
        workspaceId="ws-1"
        conversationId="cv1"
        draft={{ id: "d1", currentVersion: 2, text: "Bản đã lưu" }}
      />,
    );

  it("mọi ô nhập hiện đều có nhãn (đúng một ô: nội dung nháp)", () => {
    renderNew();
    expect(screen.getAllByLabelText(/.+/)).toHaveLength(1);
    expect(screen.getByLabelText("Soạn trả lời")).toHaveAttribute(
      "maxlength",
      "4000",
    );
  });

  it("chưa có lỗi: ô không có aria-invalid / aria-describedby", () => {
    renderNew();
    const text = screen.getByLabelText("Soạn trả lời");
    expect(text).not.toHaveAttribute("aria-invalid");
    expect(text).not.toHaveAttribute("aria-describedby");
  });

  it("nội dung chỉ có khoảng trắng: báo ngay ở ô, KHÔNG gọi action", async () => {
    renderNew();
    const text = screen.getByLabelText("Soạn trả lời");
    type(text, "   ");
    submit(text);
    await waitFor(() =>
      expect(text).toHaveAccessibleDescription(
        "Nội dung phải dài 1-4000 ký tự",
      ),
    );
    expect(text).toHaveAttribute("aria-invalid", "true");
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it("hợp lệ: gửi đủ trường ẩn (draftId, baseVersion) cùng nội dung, hiện lời báo thành công", async () => {
    renderExisting();
    const text = screen.getByLabelText("Nháp (phiên bản 2)");
    type(text, "Bản sửa");
    submit(text);
    await waitFor(() => expect(saveDraft).toHaveBeenCalledTimes(1));
    const sent = saveDraft.mock.calls[0]![3] as FormData;
    expect(sent.get("draftId")).toBe("d1");
    expect(sent.get("baseVersion")).toBe("2");
    expect(sent.get("text")).toBe("Bản sửa");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Đã lưu nháp."),
    );
  });

  it("lỗi chung từ server (xung đột phiên bản): ô chỉ được MÔ TẢ bởi lỗi, không bị đánh dấu sai; chữ đang soạn còn nguyên, KHÔNG quay về bản đã lưu", async () => {
    saveDraft.mockResolvedValue(ERR);
    renderExisting();
    const text = screen.getByLabelText(
      "Nháp (phiên bản 2)",
    ) as HTMLTextAreaElement;
    type(text, "Bản tôi đang soạn\ndòng hai");
    submit(text);
    await waitFor(() => expect(text).toHaveAccessibleDescription(GENERAL));
    expect(text).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("status")).toHaveTextContent(GENERAL);
    expect(text.value).toBe("Bản tôi đang soạn\ndòng hai");
  });

  it("lỗi theo ô từ server: ô được đánh dấu và còn nguyên chữ", async () => {
    saveDraft.mockResolvedValue({
      message: "Vui lòng sửa các trường bị đánh dấu.",
      error: true,
      runs: 1,
      fieldErrors: { text: "Nội dung phải dài 1-4000 ký tự" },
    });
    renderNew();
    const text = screen.getByLabelText("Soạn trả lời") as HTMLTextAreaElement;
    type(text, "Dạ còn hàng");
    submit(text);
    await waitFor(() =>
      expect(text).toHaveAccessibleDescription(
        "Nội dung phải dài 1-4000 ký tự",
      ),
    );
    expect(text).toHaveAttribute("aria-invalid", "true");
    expect(text.value).toBe("Dạ còn hàng");
  });

  it("thành công rồi gửi sai ở client: lời báo thành công cũ biến mất", async () => {
    renderNew();
    const text = screen.getByLabelText("Soạn trả lời");
    type(text, "Dạ còn hàng");
    submit(text);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Đã lưu nháp."),
    );
    type(screen.getByLabelText("Soạn trả lời"), "   ");
    submit(screen.getByLabelText("Soạn trả lời"));
    await waitFor(() =>
      expect(screen.getByLabelText("Soạn trả lời")).toHaveAttribute(
        "aria-invalid",
        "true",
      ),
    );
    expect(screen.queryByText("Đã lưu nháp.")).toBeNull();
    expect(saveDraft).toHaveBeenCalledTimes(1);
  });
});

describe("NewReply: nhờ AI và tự soạn không giẫm lên nhau", () => {
  const show = () =>
    render(<NewReply workspaceId="ws-1" conversationId="cv1" />);

  it("ô soạn có chữ thì không nhờ AI được; xoá hết thì được lại", () => {
    show();
    const ask = screen.getByRole("button", { name: "Nhờ AI gợi ý nháp" });
    const text = screen.getByLabelText("Soạn trả lời");
    type(text, "Dạ em");
    expect(ask).toBeDisabled();
    type(text, "  ");
    expect(ask).toBeEnabled();
  });

  it("chữ gõ trước khi trang chạy xong mã (không có sự kiện gõ): vẫn không nhờ AI được", async () => {
    const view = <NewReply workspaceId="ws-1" conversationId="cv1" />;
    const host = document.createElement("div");
    document.body.append(host);
    host.innerHTML = renderToString(view);
    screen.getByLabelText<HTMLTextAreaElement>("Soạn trả lời").value =
      "Bản gõ sớm";
    render(view, { container: host, hydrate: true });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Nhờ AI gợi ý nháp" }),
      ).toBeDisabled(),
    );
    expect(screen.getByLabelText("Soạn trả lời")).toHaveValue("Bản gõ sớm");
  });

  it("AI đang soạn thì ô soạn bị khoá; AI trả lỗi thì mở lại", async () => {
    let answer!: (v: unknown) => void;
    proposeDraft.mockReturnValue(new Promise((r) => (answer = r)));
    show();
    fireEvent.click(screen.getByRole("button", { name: "Nhờ AI gợi ý nháp" }));
    const text = screen.getByLabelText("Soạn trả lời");
    await waitFor(() => expect(text).toHaveAttribute("readonly"));
    expect(screen.queryByRole("button", { name: "Lưu nháp" })).toBeNull();
    answer({ message: "AI chưa được bật.", error: true, runs: 1 });
    await waitFor(() => expect(text).not.toHaveAttribute("readonly"));
    expect(screen.getByRole("button", { name: "Lưu nháp" })).toBeEnabled();
  });
});

describe("OpenReply: tin đi là bản đã lưu, nên không cho gửi khi ô soạn khác bản đó", () => {
  const view = (locked: string | null = null, text = "Bản đã lưu") => (
    <OpenReply
      workspaceId="ws-1"
      conversationId="cv1"
      draft={{ id: "d1", currentVersion: 1, text }}
      locked={locked}
      send={{ contextRevision: "r1", idempotencyKey: "k1" }}
    />
  );
  const sendButton = () => screen.getByRole("button", { name: "Yêu cầu gửi" });
  const box = () => screen.getByLabelText("Nháp (phiên bản 1)");

  it("sửa chưa lưu thì khoá nút gửi và nói vì sao; trả về như cũ thì mở lại", () => {
    render(view());
    expect(sendButton()).toBeEnabled();
    type(box(), "Bản tôi sửa");
    expect(sendButton()).toBeDisabled();
    expect(sendButton()).toHaveAccessibleDescription(/Lưu nháp trước/);
    type(box(), "Bản đã lưu");
    expect(sendButton()).toBeEnabled();
    expect(sendButton()).not.toHaveAccessibleDescription();
  });

  it("chỉ thêm khoảng trắng hoặc xoá trắng cũng là chưa lưu", () => {
    render(view());
    type(box(), "Bản đã lưu ");
    expect(sendButton()).toBeDisabled();
    type(box(), "");
    expect(sendButton()).toBeDisabled();
  });

  it("server từ chối lưu: chữ còn trong ô nên nút gửi vẫn khoá", async () => {
    saveDraft.mockResolvedValue(ERR);
    render(view());
    type(box(), "Bản tôi sửa");
    submit(box());
    await waitFor(() => expect(box()).toHaveAccessibleDescription(GENERAL));
    expect(box()).toHaveValue("Bản tôi sửa");
    expect(sendButton()).toBeDisabled();
  });

  it("nháp lưu với xuống dòng CRLF: chưa sửa gì thì vẫn gửi được", () => {
    render(view(null, "dòng một\r\ndòng hai"));
    expect(sendButton()).toBeEnabled();
  });

  it("HTML của server: nút gửi khoá và ô chỉ đọc, vì trình duyệt gửi được form trước khi trang chạy xong mã", () => {
    const host = document.createElement("div");
    document.body.append(host);
    host.innerHTML = renderToString(view());
    expect(sendButton()).toBeDisabled();
    expect(box()).toHaveAttribute("readonly");
    render(view(), { container: host, hydrate: true });
    expect(sendButton()).toBeEnabled();
    expect(box()).not.toHaveAttribute("readonly");
  });

  it("đang lưu: khoá cả ô soạn lẫn nút gửi, kể cả khi chữ không đổi; bị từ chối thì mở lại đúng theo chữ trong ô", async () => {
    let answer!: (v: unknown) => void;
    saveDraft.mockReturnValue(new Promise((r) => (answer = r)));
    render(view());
    submit(box());
    await waitFor(() => expect(sendButton()).toBeDisabled());
    expect(box()).toHaveAttribute("readonly");
    answer(ERR);
    await waitFor(() => expect(sendButton()).toBeEnabled());
    expect(box()).not.toHaveAttribute("readonly");
    expect(box()).toHaveValue("Bản đã lưu");
  });

  it("server từ chối lưu và React đặt lại ô: nút gửi theo chữ đang hiện, không theo lần gõ cuối", async () => {
    let answer!: (v: unknown) => void;
    saveDraft.mockReturnValue(new Promise((r) => (answer = r)));
    render(view());
    type(box(), "Bản C");
    submit(box());
    await waitFor(() => expect(box()).toHaveAttribute("readonly"));
    type(box(), "Bản đã lưu");
    answer(ERR);
    await waitFor(() => expect(box()).toHaveValue("Bản C"));
    expect(sendButton()).toBeDisabled();
  });

  it("tin đang chờ gửi: không có nút gửi; chữ chưa lưu còn nguyên và được nói rõ", () => {
    const { rerender } = render(view());
    type(box(), "Bản tôi sửa");
    rerender(view("Nháp này đang chờ gửi."));
    expect(box()).toHaveValue("Bản tôi sửa");
    expect(screen.queryByRole("button", { name: "Yêu cầu gửi" })).toBeNull();
    expect(screen.getByRole("note")).toHaveTextContent(
      "không nằm trong tin đã yêu cầu gửi",
    );
  });
});

it("nháp đang chờ gửi: chỉ đọc, nói rõ vì sao", () => {
  render(
    <DraftEditor
      workspaceId="ws-1"
      conversationId="cv1"
      draft={{ id: "d1", currentVersion: 1, text: "Dạ còn" }}
      locked="Muốn sửa thì huỷ gửi trước."
    />,
  );
  expect(screen.getByLabelText("Nháp (phiên bản 1)")).toHaveAttribute(
    "readonly",
  );
  expect(screen.getByText("Muốn sửa thì huỷ gửi trước.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Lưu nháp" })).toBeNull();
});

it("chỉ cho xác nhận đã gửi khi kết quả chưa rõ", () => {
  render(
    <ResolveButtons workspaceId="ws-1" conversationId="cv1" actionId="a1" />,
  );
  expect(screen.getByRole("button", { name: "Tin đã được gửi" })).toBeEnabled();
  expect(
    screen.queryByRole("button", { name: "Tin chưa được gửi" }),
  ).toBeNull();
});
