// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Component, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001 + FE-FORM-002 cho form soạn/sửa nháp: schema dùng chung chặn ở client, lỗi theo ô, và GIỮ chữ đang soạn
// khi server từ chối (vd nháp vừa bị người khác sửa) thay vì quay về nội dung nháp đã lưu (D-149).
const saveDraft = vi.hoisted(() => vi.fn());
const proposeDraft = vi.hoisted(() => vi.fn());
const discardDraft = vi.hoisted(() => vi.fn());
const requestSend = vi.hoisted(() => vi.fn());
const cancelSend = vi.hoisted(() => vi.fn());
const resolveSend = vi.hoisted(() => vi.fn());
vi.mock("@/app/app/[workspaceId]/conversations/actions", () => ({
  saveDraftAction: saveDraft,
  cancelActionAction: cancelSend,
  discardDraftAction: discardDraft,
  proposeDraftAction: proposeDraft,
  requestSendAction: requestSend,
  resolveUnknownAction: resolveSend,
}));

const {
  CancelButton,
  DraftEditor,
  NewReply,
  OpenReply,
  ReplyComposer,
  ResolveButtons,
} =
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
  discardDraft.mockReset().mockResolvedValue(OK);
  requestSend.mockReset().mockResolvedValue(OK);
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

  it("chỉ chuyển sang bản nháp mới khi đã nhận biên nhận", async () => {
    const receipt = {
      id: "d1",
      currentVersion: 1,
      text: "Nháp của tôi",
      source: "human",
      idempotencyKey: "key-1",
    };
    saveDraft
      .mockResolvedValueOnce(ERR)
      .mockResolvedValueOnce({ ...OK, saved: receipt });
    const onSaved = vi.fn();
    render(
      <DraftEditor
        workspaceId="ws-1"
        conversationId="cv1"
        draft={null}
        onSaved={onSaved}
      />,
    );
    const text = screen.getByLabelText("Soạn trả lời");
    type(text, receipt.text);
    submit(text);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(GENERAL),
    );
    expect(onSaved).not.toHaveBeenCalled();
    submit(text);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(receipt));
    expect(saveDraft).toHaveBeenCalledTimes(2);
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

it("AUD-CODE-067: nhận hai biên nhận do hai lần bấm lưu, dùng đúng ID và phiên bản", async () => {
  const receipt = {
    id: "d1",
    currentVersion: 1,
    text: "Bản A",
    source: "human",
    idempotencyKey: "key-1",
  };
  saveDraft
    .mockResolvedValueOnce({ ...OK, saved: receipt })
    .mockResolvedValueOnce({
      ...OK,
      saved: {
        ...receipt,
        currentVersion: 2,
        text: "Bản B",
        idempotencyKey: "key-2",
      },
    });
  render(
    <ReplyComposer
      workspaceId="ws-1"
      conversationId="cv1"
      creationId="new-1"
      renderId="r1"
      initialDraft={null}
      locked={null}
      send={{ contextRevision: "old-review", idempotencyKey: "old-key" }}
    />,
  );
  const first = screen.getByLabelText("Soạn trả lời");
  type(first, "Bản A");
  submit(first);
  const second = await screen.findByLabelText("Nháp (phiên bản 1)");
  expect(second).toHaveValue("Bản A");
  type(second, "Bản B");
  submit(second);
  const saved = await screen.findByLabelText("Nháp (phiên bản 2)");
  expect(saved).toHaveValue("Bản B");
  expect(saveDraft).toHaveBeenCalledTimes(2);
  const secondPayload = saveDraft.mock.calls[1]![3] as FormData;
  expect(secondPayload.get("draftId")).toBe("d1");
  expect(secondPayload.get("baseVersion")).toBe("1");
  const sendButton = screen.getByRole("button", { name: "Yêu cầu gửi" });
  await waitFor(() => expect(sendButton).toBeEnabled());
  fireEvent.click(sendButton);
  await waitFor(() => expect(requestSend).toHaveBeenCalledTimes(1));
  expect(requestSend.mock.calls[0]!.slice(0, 3)).toEqual(["ws-1", "cv1", "d1"]);
  const sendData = requestSend.mock.calls[0]![4] as FormData;
  expect(sendData.get("expectedDraftVersion")).toBe("2");
  expect(sendData.get("expectedContextRevision")).toBe("old-review");
  expect(sendData.get("idempotencyKey")).toBe("key-2");
});

describe("NewReply: nhờ AI và tự soạn không giẫm lên nhau", () => {
  const show = () =>
    render(
      <NewReply workspaceId="ws-1" conversationId="cv1" creationId="new-1" />,
    );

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
    const view = (
      <NewReply workspaceId="ws-1" conversationId="cv1" creationId="new-1" />
    );
    const host = document.createElement("div");
    document.body.append(host);
    host.innerHTML = renderToString(view);
    screen.getByLabelText<HTMLTextAreaElement>("Soạn trả lời").value =
      "Bản gõ sớm";
    for (const name of ["Nhờ AI gợi ý nháp", "Lưu nháp"])
      expect(screen.getByRole("button", { name })).toBeDisabled();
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

  it("bỏ nháp khi còn chữ chưa lưu: hỏi lại, Huỷ thì giữ nguyên, xác nhận mới bỏ", async () => {
    render(view());
    type(box(), "Bản tôi sửa");
    fireEvent.click(screen.getByRole("button", { name: "Bỏ nháp" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Chữ chưa lưu trong ô soạn sẽ mất");
    expect(discardDraft).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Huỷ" }));
    expect(discardDraft).not.toHaveBeenCalled();
    expect(box()).toHaveValue("Bản tôi sửa");
    fireEvent.click(screen.getByRole("button", { name: "Bỏ nháp" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Bỏ nháp" }));
    await waitFor(() => expect(discardDraft).toHaveBeenCalledTimes(1));
  });

  it.each([false, true])(
    "đang bỏ nháp thì không sửa, lưu hay gửi được, lỗi mạng thì giữ chữ (đã sửa: %s)",
    async (changed) => {
      let fail!: (e: Error) => void;
      discardDraft.mockReturnValueOnce(
        new Promise((_, reject) => (fail = reject)),
      );
      render(view());
      const text = changed ? "Bản đang sửa" : "Bản đã lưu";
      if (changed) type(box(), text);
      fireEvent.click(screen.getByRole("button", { name: "Bỏ nháp" }));
      if (changed)
        fireEvent.click(
          within(screen.getByRole("dialog")).getByRole("button", {
            name: "Bỏ nháp",
          }),
        );
      try {
        await waitFor(() => expect(discardDraft).toHaveBeenCalledTimes(1));
        expect(discardDraft.mock.calls[0]!.slice(0, 4)).toEqual([
          "ws-1",
          "cv1",
          "d1",
          1,
        ]);
        expect(box()).toHaveAttribute("readonly");
        expect(sendButton()).toBeDisabled();
        expect(screen.getByRole("button", { name: "Lưu nháp" })).toBeDisabled();
        expect(
          screen.getByRole("button", { name: /Đang bỏ nháp/ }),
        ).toBeDisabled();
      } finally {
        await act(async () => fail(new TypeError("Failed to fetch")));
      }
      await screen.findByText(/chưa rõ thao tác/);
      expect(box()).not.toHaveAttribute("readonly");
      expect(box()).toHaveValue(text);
      expect(screen.getByRole("button", { name: "Lưu nháp" })).toBeEnabled();
      expect(sendButton().hasAttribute("disabled")).toBe(changed);
    },
  );

  it("bỏ nháp khi không có chữ chưa lưu: bỏ ngay", async () => {
    render(view());
    fireEvent.click(screen.getByRole("button", { name: "Bỏ nháp" }));
    await waitFor(() => expect(discardDraft).toHaveBeenCalledTimes(1));
  });

  it("đang lưu: không hiện lại lời báo của lần gửi trước", async () => {
    const BLOCKED = "Chủ workspace chưa bật gửi tin.";
    requestSend.mockResolvedValue({ message: BLOCKED, error: true, runs: 1 });
    let answer!: (v: unknown) => void;
    saveDraft.mockReturnValue(new Promise((r) => (answer = r)));
    render(view());
    await act(async () => void fireEvent.click(sendButton()));
    await screen.findByText(BLOCKED);
    type(box(), "Bản tôi sửa");
    expect(screen.queryByText(BLOCKED)).toBeNull();
    await act(async () => submit(box()));
    await screen.findByRole("button", { name: "Đang lưu…" });
    expect(screen.queryByText(BLOCKED)).toBeNull();
    // Action treo sẽ giữ cả action của ca sau (React gộp chung).
    await act(async () => answer(OK));
    expect(screen.getByRole("button", { name: "Lưu nháp" })).toBeEnabled();
  });

  it("bị từ chối vì tin đang chờ gửi, huỷ gửi xong thì lời từ chối mất, chữ còn; bị từ chối lần nữa thì hiện lại", async () => {
    // Như server thật: mỗi lần trả một đối tượng mới.
    saveDraft.mockImplementation(async () => ({ ...ERR }));
    const { rerender } = render(view());
    type(box(), "Bản tôi sửa");
    await act(async () => submit(box()));
    await screen.findByText(GENERAL);
    rerender(view("Nháp này đang chờ gửi."));
    expect(screen.getByText(GENERAL)).toBeVisible();
    rerender(view());
    expect(screen.queryByText(GENERAL)).toBeNull();
    expect(box()).toHaveValue("Bản tôi sửa");
    expect(box()).not.toHaveAccessibleDescription();
    await act(async () => submit(box()));
    await screen.findByText(GENERAL);
  });

  it("mất kết nối lúc lưu: báo tại chỗ, chữ còn, nút gửi vẫn khoá", async () => {
    saveDraft.mockRejectedValue(new TypeError("Failed to fetch"));
    render(view());
    type(box(), "Bản tôi sửa");
    submit(box());
    await screen.findByText(/chưa chắc nháp đã lưu/);
    expect(box()).toHaveValue("Bản tôi sửa");
    expect(sendButton()).toBeDisabled();
  });

  it("mất kết nối lúc yêu cầu gửi: nói rõ là chưa chắc, bấm lại dùng cùng khoá", async () => {
    requestSend.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(view());
    fireEvent.click(sendButton());
    await screen.findByText(/chưa rõ yêu cầu gửi đã tới hay chưa/);
    fireEvent.click(sendButton());
    await waitFor(() => expect(requestSend).toHaveBeenCalledTimes(2));
    const keys = requestSend.mock.calls.map((c) =>
      (c[4] as FormData).get("idempotencyKey"),
    );
    expect(keys).toEqual(["k1", "k1"]);
  });

  it("tab mở từ trước bản triển khai mới: bảo tải lại trang, không bảo thử lại", async () => {
    const { UnrecognizedActionError } =
      await import("next/dist/client/components/unrecognized-action-error");
    saveDraft.mockRejectedValue(new UnrecognizedActionError("action lạ"));
    render(view());
    type(box(), "Bản tôi sửa");
    submit(box());
    await screen.findByText(/vừa có bản mới.*tải lại trang/);
    expect(screen.queryByText(/thử lại/)).toBeNull();
    expect(box()).toHaveValue("Bản tôi sửa");
  });

  it("lỗi của chính server vẫn ra biên lỗi, không bị coi là mất kết nối", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    saveDraft.mockRejectedValue(
      Object.assign(new Error("lỗi server"), { digest: "123" }),
    );
    class Boundary extends Component<{ page: ReactNode }, { failed: boolean }> {
      override state = { failed: false };
      static getDerivedStateFromError = () => ({ failed: true });
      override render() {
        return this.state.failed ? "biên lỗi" : this.props.page;
      }
    }
    render(<Boundary page={view()} />);
    type(box(), "Bản tôi sửa");
    submit(box());
    expect(await screen.findByText("biên lỗi")).toBeVisible();
    vi.restoreAllMocks();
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

it.each([
  [
    "Nhờ AI gợi ý nháp",
    proposeDraft,
    () => (
      <NewReply workspaceId="ws-1" conversationId="cv1" creationId="new-1" />
    ),
  ],
  [
    "Huỷ gửi",
    cancelSend,
    () => (
      <CancelButton workspaceId="ws-1" conversationId="cv1" actionId="a1" />
    ),
  ],
  [
    "Tin đã được gửi",
    resolveSend,
    () => (
      <ResolveButtons workspaceId="ws-1" conversationId="cv1" actionId="a1" />
    ),
  ],
  [
    "Bỏ nháp",
    discardDraft,
    () => (
      <OpenReply
        workspaceId="ws-1"
        conversationId="cv1"
        draft={{ id: "d1", currentVersion: 1, text: "Bản đã lưu" }}
        locked={null}
        send={{ contextRevision: "r1", idempotencyKey: "k1" }}
      />
    ),
  ],
])("mất kết nối lúc bấm %s: báo tại chỗ", async (name, action, page) => {
  action.mockReset().mockRejectedValue(new TypeError("Failed to fetch"));
  render(page());
  fireEvent.click(screen.getByRole("button", { name }));
  await screen.findByText(/chưa rõ thao tác đã chạy hay chưa/);
});
