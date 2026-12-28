// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const createPostAction = vi.fn();
vi.mock("@/app/app/[workspaceId]/posts/actions", async () => {
  const actual = await vi.importActual<
    typeof import("@/app/app/[workspaceId]/posts/actions")
  >("@/app/app/[workspaceId]/posts/actions");
  return {
    ...actual,
    createPostAction: (...args: unknown[]) => createPostAction(...args),
  };
});

const { PostForm } = await import("@/app/app/[workspaceId]/posts/post-form");

const accounts = [{ id: "acc-1", name: "Trang A", platform: "facebook" }];

describe("PostForm (AUD-CODE-009): giữ nội dung đã gõ khi action trả lỗi validate", () => {
  it("submit lỗi → textarea/select vẫn giữ giá trị đã nhập, không bị xoá trắng", async () => {
    createPostAction.mockResolvedValue({
      error: "Vui lòng sửa các trường bị đánh dấu.",
      fieldErrors: { scheduledAt: "Giờ hẹn phải ở tương lai" },
      created: 0,
    });
    render(<PostForm workspaceId="ws-1" accounts={accounts} />);

    fireEvent.change(screen.getByRole("textbox", { name: /Nội dung/ }), {
      target: { value: "bài viết dài của tôi" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Đăng/ }));

    await screen.findByText("Giờ hẹn phải ở tương lai");
    expect(createPostAction).toHaveBeenCalledOnce();
    expect(screen.getByRole("textbox", { name: /Nội dung/ })).toHaveValue(
      "bài viết dài của tôi",
    );
  });
});

it("T-667: nếu giờ hẹn đã qua khi thử lại, giữ bài và hướng dẫn đối chiếu", async () => {
  createPostAction
    .mockReset()
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce({
      created: 0,
      error: "Giờ hẹn phải ở tương lai",
      fieldErrors: { scheduledAt: "Giờ hẹn phải ở tương lai" },
    });
  render(<PostForm workspaceId="ws-1" accounts={accounts} />);
  const text = screen.getByLabelText("Nội dung");
  fireEvent.change(text, { target: { value: "Bài cần đối chiếu" } });
  fireEvent.change(screen.getByLabelText(/Hẹn giờ/), {
    target: { value: "2026-12-01T12:00" },
  });
  fireEvent.click(screen.getByRole("button", { name: /Đăng/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Thử lại" }));
  expect(
    await screen.findByText(/Không thể xác nhận lần gửi trước/),
  ).toBeVisible();
  expect(text).toHaveValue("Bài cần đối chiếu");
  expect(screen.getByRole("button")).toBeDisabled();
  const [first, retry] = createPostAction.mock.calls;
  expect(first?.[2].get("idempotencyKey")).toBeTruthy();
  expect([...retry?.[2].entries()]).toEqual([...first?.[2].entries()]);
});

it("T-670: thử lại kiểm và gửi giờ UTC đã lưu khi múi giờ thay đổi", async () => {
  createPostAction
    .mockReset()
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce({ created: 1, error: null });
  render(<PostForm workspaceId="ws-1" accounts={accounts} />);
  const text = screen.getByLabelText("Nội dung");
  fireEvent.change(text, { target: { value: "Bài hẹn giờ" } });
  fireEvent.change(screen.getByLabelText(/Hẹn giờ/), {
    target: { value: "2026-12-01T12:00" },
  });
  fireEvent.click(screen.getByRole("button", { name: /Đăng/ }));
  const retry = await screen.findByRole("button", { name: "Thử lại" });
  // Mô phỏng lần quy đổi sau đổi múi giờ vượt năm 9999.
  const iso = vi
    .spyOn(Date.prototype, "toISOString")
    .mockReturnValue("+010000-01-01T07:59:00.000Z");
  try {
    fireEvent.click(retry);
    await waitFor(() =>
      expect(screen.getByLabelText("Nội dung")).toHaveValue(""),
    );
    expect(createPostAction).toHaveBeenCalledTimes(2);
    const [first, second] = createPostAction.mock.calls;
    expect(second?.[2].get("scheduledAt")).toBe(first?.[2].get("scheduledAt"));
  } finally {
    iso.mockRestore();
  }
});
