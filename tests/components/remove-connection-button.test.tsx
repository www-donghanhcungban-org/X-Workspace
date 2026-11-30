// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const removeConnectionAction = vi.fn();
vi.mock("@/app/app/[workspaceId]/connections/actions", () => ({
  removeConnectionAction: (...args: unknown[]) =>
    removeConnectionAction(...args),
}));

const { RemoveConnectionButton } =
  await import("@/app/app/[workspaceId]/connections/remove-connection-button");

describe("RemoveConnectionButton (UX-STATE-006, UX-STATE-008)", () => {
  it("bấm Xoá → mở dialog; bấm xác nhận → gọi action đúng workspace/connection một lần", async () => {
    removeConnectionAction.mockResolvedValue(undefined);
    render(
      <RemoveConnectionButton
        workspaceId="ws-1"
        connectionId="conn-1"
        label="Trang A"
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Xoá kết nối Trang A" }),
    );
    const confirmButtons = screen.getAllByRole("button", {
      name: "Xoá kết nối Trang A",
    });
    fireEvent.click(confirmButtons[1]!);
    await waitFor(() =>
      expect(removeConnectionAction).toHaveBeenCalledWith("ws-1", "conn-1"),
    );
    expect(removeConnectionAction).toHaveBeenCalledOnce();
  });

  it("dịch vụ lỗi → hiện thông điệp lỗi, không vỡ trang", async () => {
    removeConnectionAction.mockRejectedValue(new Error("Mất kết nối mạng"));
    render(
      <RemoveConnectionButton
        workspaceId="ws-1"
        connectionId="conn-1"
        label="Trang A"
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Xoá kết nối Trang A" }),
    );
    const confirmButtons = screen.getAllByRole("button", {
      name: "Xoá kết nối Trang A",
    });
    fireEvent.click(confirmButtons[1]!);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Mất kết nối mạng",
    );
  });
});
