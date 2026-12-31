// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-007: form tạo mới gửi khoá yêu cầu cùng dữ liệu; gửi lại cùng nội dung giữ nguyên khoá.
const action = vi.hoisted(() => vi.fn());
vi.mock("@/app/app/actions", () => ({ createWorkspaceAction: action }));

const { CreateWorkspaceForm } = await import("@/app/app/create-workspace-form");
const { DecisionForm } =
  await import("@/app/app/[workspaceId]/projects/[projectId]/forms");

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

/** Gửi form rồi trả khoá mà action lần thứ `call` nhận được. */
const submit = async (
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string,
  spy: typeof action,
  call: number,
) => {
  fireEvent.change(input, { target: { value } });
  fireEvent.submit(input.form!);
  await waitFor(() => expect(spy).toHaveBeenCalledTimes(call));
  return (spy.mock.calls[call - 1]!.at(-1) as FormData).get("requestId");
};

beforeEach(() => {
  action.mockReset();
  action.mockResolvedValue({ error: "Bị từ chối" });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("khoá yêu cầu của form tạo workspace", () => {
  const field = () =>
    screen.getByLabelText<HTMLInputElement>(/Tên workspace \(/);

  it("gửi lại cùng tên giữ khoá; đổi tên thì khoá mới", async () => {
    render(<CreateWorkspaceForm />);
    const first = await submit(field(), "Cửa hàng", action, 1);
    expect(first).toMatch(UUID);
    expect(await submit(field(), "Cửa hàng", action, 2)).toBe(first);
    const other = await submit(field(), "Tên khác", action, 3);
    expect(other).toMatch(UUID);
    expect(other).not.toBe(first);
  });

  it("mất phản hồi: form còn nguyên và gửi lại đúng khoá cũ", async () => {
    action.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<CreateWorkspaceForm />);
    const first = await submit(field(), "Cửa hàng", action, 1);
    await screen.findByText(/Gửi lại/);
    expect(field().value).toBe("Cửa hàng");
    expect(await submit(field(), "Cửa hàng", action, 2)).toBe(first);
  });

  it("trang HTTP không có randomUUID vẫn có khoá", async () => {
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: real.getRandomValues.bind(real),
    });
    render(<CreateWorkspaceForm />);
    expect(await submit(field(), "Cửa hàng", action, 1)).toMatch(UUID);
  });
});

describe("khoá yêu cầu của form quyết định", () => {
  const spy = vi.fn();
  const field = () =>
    screen.getByLabelText<HTMLTextAreaElement>("Nội dung quyết định");
  const show = () =>
    render(
      <DecisionForm
        submitAction={spy}
        sources={[{ id: "e1", label: "Bằng chứng 1" }]}
        active={[]}
      />,
    );

  beforeEach(() => {
    spy.mockReset();
    spy.mockResolvedValue({ message: "Đã ghi", error: false, runs: 1 });
  });

  it("mất phản hồi giữ khoá; ghi xong thì lần sau khoá mới", async () => {
    spy.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    show();
    const first = await submit(field(), "Chốt giá", spy, 1);
    await screen.findByText(/Gửi lại/);
    expect(await submit(field(), "Chốt giá", spy, 2)).toBe(first);
    await screen.findByText("Đã ghi");
    expect(await submit(field(), "Chốt giá", spy, 3)).not.toBe(first);
  });
});
