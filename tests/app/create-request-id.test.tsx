// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-007: form tạo mới gửi khoá yêu cầu cùng dữ liệu; gửi lại cùng nội dung giữ nguyên khoá.
const action = vi.hoisted(() => vi.fn());
vi.mock("@/app/app/actions", () => ({ createWorkspaceAction: action }));

const { CreateWorkspaceForm } = await import("@/app/app/create-workspace-form");

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

beforeEach(() => {
  action.mockReset();
  action.mockResolvedValue({ error: "Mất kết nối" });
});

describe("khoá yêu cầu của form tạo workspace", () => {
  it("gửi lại cùng tên giữ khoá; đổi tên thì khoá mới", async () => {
    render(<CreateWorkspaceForm />);
    const name = screen.getByLabelText<HTMLInputElement>(/Tên workspace/);
    const send = async (value: string, call: number) => {
      fireEvent.change(name, { target: { value } });
      fireEvent.submit(name.form!);
      await waitFor(() => expect(action).toHaveBeenCalledTimes(call));
      return (action.mock.calls[call - 1]![1] as FormData).get("requestId");
    };
    const first = await send("Cửa hàng", 1);
    expect(first).toMatch(UUID);
    expect(await send("Cửa hàng", 2)).toBe(first);
    const other = await send("Tên khác", 3);
    expect(other).toMatch(UUID);
    expect(other).not.toBe(first);
  });
});
