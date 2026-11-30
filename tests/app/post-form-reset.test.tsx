// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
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
