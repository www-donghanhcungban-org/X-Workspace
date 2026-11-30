// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ConfirmSubmitButton } from "@/app/_components/confirm-submit-button";

function setup(onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())) {
  render(
    <form onSubmit={onSubmit}>
      <ConfirmSubmitButton
        objectLabel="kết nối Trang A"
        consequence="Mất toàn bộ dữ liệu đồng bộ."
        confirmLabel="Xoá kết nối"
        pending={false}
      />
    </form>,
  );
  return { onSubmit };
}

describe("ConfirmSubmitButton (UX-STATE-008)", () => {
  it("dialog đóng mặc định", () => {
    setup();
    expect(screen.getByRole("dialog", { hidden: true })).not.toHaveAttribute(
      "open",
    );
  });

  // Nhãn đầy đủ (confirmLabel + objectLabel) — phân biệt nhiều hàng cùng hành động trên một trang
  // (a11y) và tránh hai nút trùng tên khi dialog mở.
  const FULL_LABEL = "Xoá kết nối kết nối Trang A";

  it("bấm nút trình kích mở dialog nêu rõ đối tượng và hậu quả", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: FULL_LABEL }));
    expect(screen.getByRole("dialog")).toHaveAttribute("open");
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === "P" &&
          el.textContent ===
            "Xoá kết nối kết nối Trang A? Mất toàn bộ dữ liệu đồng bộ.",
      ),
    ).toBeInTheDocument();
  });

  it("bấm Huỷ đóng dialog, KHÔNG gửi form", () => {
    const { onSubmit } = setup();
    fireEvent.click(screen.getByRole("button", { name: FULL_LABEL }));
    fireEvent.click(screen.getByRole("button", { name: "Huỷ" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("bấm nút xác nhận trong dialog gửi đúng form cha", () => {
    const { onSubmit } = setup();
    fireEvent.click(screen.getByRole("button", { name: FULL_LABEL }));
    const buttons = screen.getAllByRole("button", { name: FULL_LABEL });
    // Nút thứ hai là nút xác nhận bên trong dialog (nút trình kích đứng trước).
    fireEvent.click(buttons[1]!);
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("pending=true vô hiệu nút xác nhận, không double-submit (UX-STATE-006)", () => {
    render(
      <form>
        <ConfirmSubmitButton
          objectLabel="kết nối Trang A"
          consequence="Mất toàn bộ dữ liệu đồng bộ."
          confirmLabel="Xoá kết nối"
          pending={true}
        />
      </form>,
    );
    fireEvent.click(screen.getByRole("button", { name: FULL_LABEL }));
    expect(screen.getByRole("button", { name: "Đang xử lý…" })).toBeDisabled();
  });
});
