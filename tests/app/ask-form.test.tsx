// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AskForm } from "@/app/app/[workspaceId]/search/ask-form";

// FE-FORM-001 + FE-FORM-002 cho form hỏi đáp: schema dùng chung chặn ở client, lỗi theo ô, GIỮ câu hỏi đã gõ khi server
// từ chối (D-149), và kết quả cũ của câu hỏi trước không đứng cạnh câu hỏi mới.
const askAction = vi.fn();

const submit = (el: HTMLElement) => {
  const form = (el as HTMLTextAreaElement).form;
  expect(form).not.toBeNull();
  fireEvent.submit(form!);
};
const type = (el: HTMLElement, value: string) =>
  fireEvent.change(el, { target: { value } });
const QUESTION_MESSAGE = "Câu hỏi phải dài 1-1000 ký tự";
const ANSWER = {
  answer: "Cửa hàng mở lúc 8 giờ.",
  message: null,
  error: false,
  citations: [],
  runs: 1,
};
const box = () => screen.getByLabelText("Câu hỏi") as HTMLTextAreaElement;

beforeEach(() => {
  askAction.mockReset().mockResolvedValue(ANSWER);
});

describe("AskForm", () => {
  it("chưa có lỗi: ô không có aria-invalid / aria-describedby; có giới hạn độ dài", () => {
    render(<AskForm submitAction={askAction.bind(null, "ws-1")} />);
    expect(box()).not.toHaveAttribute("aria-invalid");
    expect(box()).not.toHaveAttribute("aria-describedby");
    expect(box()).toHaveAttribute("maxlength", "1000");
    expect(screen.getAllByLabelText(/.+/)).toHaveLength(1);
  });

  it("câu hỏi chỉ có khoảng trắng: báo ngay ở ô, KHÔNG gọi action", async () => {
    render(<AskForm submitAction={askAction.bind(null, "ws-1")} />);
    type(box(), "   ");
    submit(box());
    await waitFor(() =>
      expect(box()).toHaveAccessibleDescription(QUESTION_MESSAGE),
    );
    expect(box()).toHaveAttribute("aria-invalid", "true");
    expect(askAction).not.toHaveBeenCalled();
  });

  it("hợp lệ: action nhận câu hỏi, câu trả lời hiện trong vùng trạng thái", async () => {
    render(<AskForm submitAction={askAction.bind(null, "ws-1")} />);
    type(box(), "Mấy giờ mở cửa?");
    submit(box());
    await waitFor(() => expect(askAction).toHaveBeenCalledTimes(1));
    expect((askAction.mock.calls[0]![2] as FormData).get("question")).toBe(
      "Mấy giờ mở cửa?",
    );
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Cửa hàng mở lúc 8 giờ.",
      ),
    );
  });

  it("lỗi chung từ server (AI tắt): ô chỉ được MÔ TẢ bởi lỗi, không bị đánh dấu sai; câu hỏi còn nguyên", async () => {
    const GENERAL = "AI chưa được bật trên máy chủ này.";
    askAction.mockResolvedValue({
      answer: null,
      message: GENERAL,
      error: true,
      citations: [],
      runs: 1,
    });
    render(<AskForm submitAction={askAction.bind(null, "ws-1")} />);
    type(box(), "Câu hỏi dài\nhai dòng");
    submit(box());
    await waitFor(() => expect(box()).toHaveAccessibleDescription(GENERAL));
    expect(box()).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("status")).toHaveTextContent(GENERAL);
    expect(box().value).toBe("Câu hỏi dài\nhai dòng");
  });

  it("lỗi theo ô từ server: ô được đánh dấu và còn nguyên chữ", async () => {
    askAction.mockResolvedValue({
      answer: null,
      message: "Vui lòng sửa các trường bị đánh dấu.",
      error: true,
      citations: [],
      runs: 1,
      fieldErrors: { question: QUESTION_MESSAGE },
    });
    render(<AskForm submitAction={askAction.bind(null, "ws-1")} />);
    type(box(), "Hỏi gì đó");
    submit(box());
    await waitFor(() =>
      expect(box()).toHaveAccessibleDescription(QUESTION_MESSAGE),
    );
    expect(box()).toHaveAttribute("aria-invalid", "true");
    expect(box().value).toBe("Hỏi gì đó");
  });

  it("không trả lời được (không phải lỗi): hiện lý do, không đánh dấu ô", async () => {
    askAction.mockResolvedValue({
      answer: null,
      message: "Không tìm thấy nguồn nào liên quan.",
      error: false,
      citations: [],
      runs: 1,
    });
    render(<AskForm submitAction={askAction.bind(null, "ws-1")} />);
    type(box(), "Hỏi gì đó");
    submit(box());
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Không tìm thấy nguồn nào liên quan.",
      ),
    );
    expect(box()).not.toHaveAttribute("aria-invalid");
    // Không phải lỗi: lý do không thành lỗi chung, ô không được gắn mô tả lỗi, không có vùng màu lỗi.
    expect(box()).not.toHaveAttribute("aria-describedby");
    expect(
      screen.getByText("Không tìm thấy nguồn nào liên quan."),
    ).not.toHaveClass("text-danger");
    // Không trả lời được: người dùng sẽ diễn đạt lại câu hỏi, nên câu đã gõ phải còn nguyên (không bị form reset xoá).
    expect(box().value).toBe("Hỏi gì đó");
  });

  it("không trả lời được rồi hỏi câu khác có trả lời: lý do cũ biến mất, ô được làm mới", async () => {
    askAction.mockResolvedValueOnce({
      answer: null,
      message: "Không tìm thấy nguồn nào liên quan.",
      error: false,
      citations: [],
      runs: 1,
    });
    render(<AskForm submitAction={askAction.bind(null, "ws-1")} />);
    type(box(), "Hỏi gì đó");
    submit(box());
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Không tìm thấy nguồn nào liên quan.",
      ),
    );
    type(box(), "Mấy giờ mở cửa?");
    submit(box());
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Cửa hàng mở lúc 8 giờ.",
      ),
    );
    expect(
      screen.queryByText("Không tìm thấy nguồn nào liên quan."),
    ).toBeNull();
    expect(box().value).toBe("");
  });

  it("có câu trả lời: ô câu hỏi được làm mới cho câu kế (hành vi giữ nguyên)", async () => {
    render(<AskForm submitAction={askAction.bind(null, "ws-1")} />);
    type(box(), "Mấy giờ mở cửa?");
    submit(box());
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Cửa hàng mở lúc 8 giờ.",
      ),
    );
    expect(box().value).toBe("");
  });

  it("đã có câu trả lời rồi gửi sai ở client: câu trả lời cũ biến mất, action không bị gọi thêm", async () => {
    render(<AskForm submitAction={askAction.bind(null, "ws-1")} />);
    type(box(), "Mấy giờ mở cửa?");
    submit(box());
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Cửa hàng mở lúc"),
    );
    type(box(), "   ");
    submit(box());
    await waitFor(() => expect(box()).toHaveAttribute("aria-invalid", "true"));
    expect(screen.queryByText(/Cửa hàng mở lúc/)).toBeNull();
    expect(askAction).toHaveBeenCalledTimes(1);
  });
});
