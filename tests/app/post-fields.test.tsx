// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PostFields } from "@/app/app/[workspaceId]/posts/post-form";
import type { PostFormState } from "@/app/app/[workspaceId]/posts/actions";

const accounts = [{ id: "acc-1", name: "Trang A", platform: "facebook" }];

describe("PostFields (FE-FORM-002)", () => {
  it("không có lỗi: aria-invalid vắng mặt, không hiện thông điệp lỗi trường", () => {
    const state: PostFormState = { error: null, created: 0 };
    render(
      <PostFields
        state={state}
        action={vi.fn()}
        pending={false}
        accounts={accounts}
      />,
    );
    expect(screen.getByRole("combobox")).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText("Chọn tài khoản")).not.toBeInTheDocument();
  });

  it("có fieldErrors: ô tương ứng có aria-invalid + aria-describedby trỏ đúng thông điệp", () => {
    const state: PostFormState = {
      error: "Vui lòng sửa các trường bị đánh dấu.",
      fieldErrors: {
        accountId: "Chọn tài khoản",
        text: "Nội dung bài đăng không được rỗng",
      },
      created: 0,
    };
    render(
      <PostFields
        state={state}
        action={vi.fn()}
        pending={false}
        accounts={accounts}
      />,
    );
    const select = screen.getByRole("combobox");
    expect(select).toHaveAttribute("aria-invalid", "true");
    expect(select.getAttribute("aria-describedby")).toBe("accountId-error");
    expect(screen.getByText("Chọn tài khoản")).toHaveAttribute(
      "id",
      "accountId-error",
    );

    const textarea = screen.getByRole("textbox", { name: /Nội dung/ });
    expect(textarea).toHaveAttribute("aria-invalid", "true");
    expect(textarea.getAttribute("aria-describedby")).toBe("text-error");

    // Hồi quy: tóm tắt chung không được tự là role="alert" thứ hai khi đã có alert theo trường
    // (từng làm e2e posts.spec.ts strict-mode-violation vì 2 phần tử role="alert" khớp cùng locator).
    expect(screen.getAllByRole("alert")).toHaveLength(2);
  });
});
