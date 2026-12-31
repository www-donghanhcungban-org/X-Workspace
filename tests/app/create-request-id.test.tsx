// @vitest-environment jsdom
import {
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useKeepFormOnLost } from "@/app/_components/use-online-form";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => router,
}));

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

  it("AUD-CODE-110: dữ liệu sai không cấp khoá workspace", () => {
    render(<CreateWorkspaceForm />);
    fireEvent.change(field(), { target: { value: "   " } });
    const form = field().form!;
    fireEvent.submit(form);
    expect(action).not.toHaveBeenCalled();
    expect(new FormData(form).get("requestId")).toBe("");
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
    router.refresh.mockClear();
    spy.mockReset();
    spy.mockResolvedValue({ message: "Đã ghi", error: false, runs: 1 });
  });

  it("mất phản hồi giữ khoá; ghi xong thì lần sau khoá mới", async () => {
    spy.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    show();
    const first = await submit(field(), "Chốt giá", spy, 1);
    await screen.findByText(/Gửi lại/);
    expect(router.refresh).not.toHaveBeenCalled();
    expect(await submit(field(), "Chốt giá", spy, 2)).toBe(first);
    await screen.findByText("Đã ghi");
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(await submit(field(), "Chốt giá", spy, 3)).not.toBe(first);
  });

  const form = (active: { id: string; label: string }[]) => (
    <DecisionForm
      submitAction={spy}
      sources={[{ id: "e1", label: "Bằng chứng 1" }]}
      active={active}
    />
  );
  const resend = async (call: number) => {
    fireEvent.submit(field().form!);
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(call));
    return (spy.mock.calls[call - 1]!.at(-1) as FormData).get("requestId");
  };

  // AUD-CODE-103: trang làm mới đổi danh sách quyết định, người dùng không sửa gì.
  it("trang làm mới thêm hoặc bớt ô chọn không đổi khoá", async () => {
    spy.mockRejectedValue(new TypeError("Failed to fetch"));
    const view = render(form([]));
    const first = await submit(field(), "Chốt giá", spy, 1);
    await screen.findByText(/Gửi lại/);
    view.rerender(form([{ id: "d1", label: "Cũ" }]));
    expect(await resend(2)).toBe(first);

    fireEvent.change(screen.getByLabelText(/Thay quyết định/), {
      target: { value: "d1" },
    });
    const replacing = await resend(3);
    expect(replacing).not.toBe(first);
    await screen.findByText(/Gửi lại/);
    view.rerender(form([]));
    expect(await resend(4)).toBe(replacing);
  });

  it.each([
    { stillAvailable: false, final: "", same: true },
    { stillAvailable: true, final: "", same: false },
    { stillAvailable: false, final: "b", same: false },
  ])(
    "AUD-CODE-111: còn A=$stillAvailable, chọn '$final' sau làm mới",
    async ({ stillAvailable, final, same }) => {
      spy.mockRejectedValue(new TypeError("Failed to fetch"));
      const a = { id: "a", label: "A" };
      const b = { id: "b", label: "B" };
      const view = render(form([a, b]));
      const choose = (value: string) =>
        fireEvent.change(screen.getByLabelText(/Thay quyết định/), {
          target: { value },
        });
      choose("a");
      const first = await submit(field(), "Chốt giá", spy, 1);
      expect(first).toMatch(UUID);
      expect((spy.mock.calls[0]!.at(-1) as FormData).get("supersedes")).toBe(
        "a",
      );
      await screen.findByText(/Gửi lại/);
      view.rerender(form(stillAvailable ? [a, b] : [b]));
      choose("b");
      if (final !== "b") choose(final);
      const next = await resend(2);
      expect(next).toMatch(UUID);
      expect((spy.mock.calls[1]!.at(-1) as FormData).get("supersedes")).toBe(
        final,
      );
      expect(next === first).toBe(same);
    },
  );

  it("AUD-CODE-108: thêm ô rồi sửa và hoàn nguyên nội dung không đổi khoá", async () => {
    spy.mockRejectedValue(new TypeError("Failed to fetch"));
    const view = render(form([]));
    const first = await submit(field(), "Chốt giá", spy, 1);
    await screen.findByText(/Gửi lại/);
    view.rerender(form([{ id: "d1", label: "Cũ" }]));
    fireEvent.change(field(), { target: { value: "Đang sửa" } });
    expect(await submit(field(), "Chốt giá", spy, 2)).toBe(first);
  });

  it("AUD-CODE-109: dán nội dung mới chỉ phát input vẫn đổi khoá", async () => {
    spy.mockRejectedValue(new TypeError("Failed to fetch"));
    show();
    const first = await submit(field(), "Chốt giá", spy, 1);
    await screen.findByText(/Gửi lại/);
    // Gán qua setter React theo dõi để sự kiện input không phát thêm onChange.
    field().value = "Giá mới";
    fireEvent.input(field());
    const next = await resend(2);
    expect(next).toMatch(UUID);
    expect(next).not.toBe(first);
  });

  // AUD-CODE-104: lần gửi bị client từ chối không được đè khoá.
  it("gõ sai rồi gõ lại nội dung cũ vẫn giữ khoá", async () => {
    spy.mockRejectedValue(new TypeError("Failed to fetch"));
    render(form([]));
    const first = await submit(field(), "Chốt giá", spy, 1);
    await screen.findByText(/Gửi lại/);
    fireEvent.change(field(), { target: { value: "   " } });
    fireEvent.submit(field().form!);
    expect(await submit(field(), "Chốt giá", spy, 2)).toBe(first);
  });
});

// AUD-CODE-105: hai nhánh giữ D-194 của useKeepFormOnLost.
describe("useKeepFormOnLost", () => {
  const server = async (prev: string) => prev;
  const failed = (_prev: string, message: string) => message;

  it("trước khi trang chạy xong mã trả nguyên server action", () => {
    let used: unknown;
    const Probe = () => {
      used = useKeepFormOnLost(server, failed);
      return null;
    };
    renderToString(<Probe />);
    expect(used).toBe(server);
  });

  it("lỗi có digest (chuyển trang, lỗi server) đi tiếp đến Next.js", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT",
    });
    const { result } = renderHook(() =>
      useKeepFormOnLost<string>(() => Promise.reject(redirect), failed),
    );
    await expect(result.current("", new FormData())).rejects.toBe(redirect);
  });
});
