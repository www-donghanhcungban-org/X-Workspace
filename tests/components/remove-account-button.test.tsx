// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const removeAccountAction = vi.fn();
vi.mock("@/app/app/[workspaceId]/connections/actions", () => ({
  removeAccountAction: (...args: unknown[]) => removeAccountAction(...args),
}));

const { RemoveAccountButton } =
  await import("@/app/app/[workspaceId]/connections/remove-account-button");

describe("RemoveAccountButton (AUD-XFEAT-005, UX-STATE-006/008)", () => {
  it("bấm Xoá → mở dialog; bấm xác nhận → gọi action đúng workspace/account một lần", async () => {
    removeAccountAction.mockResolvedValue(undefined);
    render(
      <RemoveAccountButton
        workspaceId="ws-1"
        accountId="acc-1"
        displayName="Trang Một"
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Xoá tài khoản Trang Một" }),
    );
    const confirmButtons = screen.getAllByRole("button", {
      name: "Xoá tài khoản Trang Một",
    });
    fireEvent.click(confirmButtons[1]!);
    await waitFor(() =>
      expect(removeAccountAction).toHaveBeenCalledWith("ws-1", "acc-1"),
    );
    expect(removeAccountAction).toHaveBeenCalledOnce();
  });

  it("dịch vụ lỗi → hiện thông điệp lỗi, không vỡ trang", async () => {
    removeAccountAction.mockRejectedValue(new Error("Mất kết nối mạng"));
    render(
      <RemoveAccountButton
        workspaceId="ws-1"
        accountId="acc-1"
        displayName="Trang Một"
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Xoá tài khoản Trang Một" }),
    );
    const confirmButtons = screen.getAllByRole("button", {
      name: "Xoá tài khoản Trang Một",
    });
    fireEvent.click(confirmButtons[1]!);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Mất kết nối mạng",
    );
  });
});
