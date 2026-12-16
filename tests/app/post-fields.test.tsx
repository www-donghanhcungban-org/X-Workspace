// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PostFields } from "@/app/app/[workspaceId]/posts/post-form";
import type { PostFormState } from "@/app/app/[workspaceId]/posts/actions";

const accounts = [{ id: "acc-1", name: "Trang A", platform: "facebook" }];

describe("PostFields (FE-FORM-002)", () => {
  it("nội dung chỉ có khoảng trắng bị schema client chặn, hiển thị lỗi theo ô", async () => {
    const action = vi.fn();
    render(
      <PostFields
        state={{ error: null, created: 0 }}
        action={action}
        pending={false}
        accounts={accounts}
      />,
    );
    const text = screen.getByRole("textbox", { name: /Nội dung/ });
    fireEvent.change(text, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: /Đăng/ }));
    expect(
      await screen.findByText("Nội dung bài đăng không được rỗng"),
    ).toBeVisible();
    expect(text).toHaveAttribute("aria-invalid", "true");
    expect(text).toHaveValue("   ");
    expect(action).not.toHaveBeenCalled();
    fireEvent.change(text, { target: { value: "Nội dung hợp lệ" } });
    fireEvent.click(screen.getByRole("button", { name: /Đăng/ }));
    await waitFor(() => expect(action).toHaveBeenCalledOnce());
    expect(text).not.toHaveAttribute("aria-invalid");
  });

  it("client chuyển giờ đúng cấu trúc cho server quyết, không dùng đồng hồ máy người dùng", async () => {
    const action = vi.fn();
    render(
      <PostFields
        state={{ error: null, created: 0 }}
        action={action}
        pending={false}
        accounts={accounts}
      />,
    );
    const text = screen.getByRole("textbox", { name: /Nội dung/ });
    fireEvent.change(text, { target: { value: "Nội dung" } });
    const date = screen.getByLabelText(/Hẹn giờ/);
    fireEvent.change(date, { target: { value: "2020-01-01T12:00" } });
    fireEvent.click(screen.getByRole("button", { name: /Đăng/ }));
    await waitFor(() => expect(action).toHaveBeenCalledOnce());
    expect(date).not.toHaveAttribute("aria-invalid");
    expect(text).toHaveValue("Nội dung");
  });

  it("ngày giờ đang nhập dở có badInput thì chặn, không biến thành đăng ngay", async () => {
    const action = vi.fn();
    render(
      <PostFields
        state={{ error: null, created: 0 }}
        action={action}
        pending={false}
        accounts={accounts}
      />,
    );
    fireEvent.change(screen.getByRole("textbox", { name: /Nội dung/ }), {
      target: { value: "Nội dung" },
    });
    const date = screen.getByLabelText(/Hẹn giờ/) as HTMLInputElement;
    vi.spyOn(date, "validity", "get").mockReturnValue({
      badInput: true,
    } as ValidityState);
    fireEvent.click(screen.getByRole("button", { name: /Đăng/ }));
    expect(await screen.findByText("Nhập đầy đủ ngày và giờ.")).toBeVisible();
    expect(date).toHaveAttribute("aria-invalid", "true");
    expect(action).not.toHaveBeenCalled();
  });

  it("không có tài khoản: lỗi client hiển thị tiếng Việt và không gửi", async () => {
    const action = vi.fn();
    render(
      <PostFields
        state={{ error: null, created: 0 }}
        action={action}
        pending={false}
        accounts={[]}
      />,
    );
    fireEvent.change(screen.getByRole("textbox", { name: /Nội dung/ }), {
      target: { value: "Nội dung" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Đăng/ }));
    expect(await screen.findByText("Chọn tài khoản")).toBeVisible();
    expect(screen.getByRole("combobox")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(action).not.toHaveBeenCalled();
  });

  it("giờ hẹn hợp lệ vẫn chuyển sang ISO UTC khi gửi action", async () => {
    const action = vi.fn();
    render(
      <PostFields
        state={{ error: null, created: 0 }}
        action={action}
        pending={false}
        accounts={accounts}
      />,
    );
    fireEvent.change(screen.getByRole("textbox", { name: /Nội dung/ }), {
      target: { value: "Bài hợp lệ" },
    });
    fireEvent.change(screen.getByLabelText(/Hẹn giờ/), {
      target: { value: "2100-01-01T12:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Đăng/ }));
    await waitFor(() => expect(action).toHaveBeenCalledOnce());
    const sent = action.mock.calls[0]![0] as FormData;
    expect(sent.get("scheduledAt")).toBe(
      new Date("2100-01-01T12:00").toISOString(),
    );
    expect(sent.has("scheduledAtLocal")).toBe(false);
  });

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
