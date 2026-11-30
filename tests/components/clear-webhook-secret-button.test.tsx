// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const clearWebhookSecretAction = vi.fn();
vi.mock("@/app/app/[workspaceId]/connections/actions", () => ({
  clearWebhookSecretAction: (...args: unknown[]) =>
    clearWebhookSecretAction(...args),
}));

const { ClearWebhookSecretButton } =
  await import("@/app/app/[workspaceId]/connections/clear-webhook-secret-button");

describe("ClearWebhookSecretButton (AUD-XFEAT-005, UX-STATE-006/008)", () => {
  it("bấm Tắt → mở dialog; bấm xác nhận → gọi action đúng workspace/connection một lần", async () => {
    clearWebhookSecretAction.mockResolvedValue(undefined);
    render(
      <ClearWebhookSecretButton
        workspaceId="ws-1"
        connectionId="conn-1"
        label="Trang A"
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Tắt webhook của Trang A" }),
    );
    const confirmButtons = screen.getAllByRole("button", {
      name: "Tắt webhook của Trang A",
    });
    fireEvent.click(confirmButtons[1]!);
    await waitFor(() =>
      expect(clearWebhookSecretAction).toHaveBeenCalledWith("ws-1", "conn-1"),
    );
    expect(clearWebhookSecretAction).toHaveBeenCalledOnce();
  });

  it("dịch vụ lỗi → hiện thông điệp lỗi, không vỡ trang", async () => {
    clearWebhookSecretAction.mockRejectedValue(new Error("Mất kết nối mạng"));
    render(
      <ClearWebhookSecretButton
        workspaceId="ws-1"
        connectionId="conn-1"
        label="Trang A"
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Tắt webhook của Trang A" }),
    );
    const confirmButtons = screen.getAllByRole("button", {
      name: "Tắt webhook của Trang A",
    });
    fireEvent.click(confirmButtons[1]!);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Mất kết nối mạng",
    );
  });
});
