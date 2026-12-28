// @vitest-environment jsdom
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  requireWorkspace: vi.fn(),
  getTask: vi.fn(),
  listTasks: vi.fn(),
  listBindings: vi.fn(),
  startPairing: vi.fn(),
  confirmBinding: vi.fn(),
  revokeBinding: vi.fn(),
  cancelTask: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/src/server/runtime", () => ({
  requireWorkspace: mock.requireWorkspace,
  getContainer: () => ({ services: { tasks: mock } }),
}));
vi.mock("@/src/config/env", () => ({
  processEnv: () => ({}),
  loadEnv: () => ({
    HERMES_WORKSPACE_ID: "20000000-0000-4000-8000-000000000001",
    AGENT_TASKS_ENABLED: "true",
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mock.refresh }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@/app/app/[workspaceId]/tasks/actions", () => ({
  startPairingAction: mock.startPairing,
  confirmBindingAction: mock.confirmBinding,
  revokeBindingAction: mock.revokeBinding,
  cancelTaskAction: mock.cancelTask,
}));

import TaskPage from "@/app/app/[workspaceId]/tasks/[taskId]/page";
import {
  ConfirmBindingForm,
  PairingForm,
} from "@/app/app/[workspaceId]/tasks/forms";
import TasksPage from "@/app/app/[workspaceId]/tasks/page";

const WS = "20000000-0000-4000-8000-000000000001";
const TASK = "20000000-0000-4000-8000-000000000003";
const BINDING = "20000000-0000-4000-8000-000000000002";
const task = (over: Record<string, unknown> = {}) => ({
  id: TASK,
  state: "completed",
  prompt: "Kiểm tra nội dung đã giao",
  output: "Kết quả kiểm tra",
  errorCode: null,
  cancelRequestedAt: null,
  ...over,
});
const taskPage = () =>
  TaskPage({ params: Promise.resolve({ workspaceId: WS, taskId: TASK }) });
const tasksPage = () =>
  TasksPage({ params: Promise.resolve({ workspaceId: WS }) });

beforeEach(() => {
  for (const fn of Object.values(mock)) fn.mockReset();
  mock.requireWorkspace.mockResolvedValue({
    user: { id: "owner" },
    workspace: { id: WS, role: "owner" },
  });
  mock.getTask.mockResolvedValue(task());
  mock.listTasks.mockResolvedValue([]);
  mock.listBindings.mockResolvedValue([]);
  mock.startPairing.mockResolvedValue({ error: null });
  mock.confirmBinding.mockResolvedValue({ error: null, ok: true });
});

describe("Giao việc UI: kết quả, trạng thái và liên kết [F-008/AC-17]", () => {
  it.each(["<script>alert(1)</script>", '<img src="x" onerror="alert(1)">'])(
    "output không tin cậy hiện nguyên văn, không thành HTML: %s",
    async (payload) => {
      mock.getTask.mockResolvedValue(task({ output: payload }));
      render(await taskPage());
      const region = screen.getByRole("region", {
        name: "Kết quả Hermes trả về",
      });
      expect(within(region).getByText(payload)).toBeVisible();
      expect(within(region).queryByRole("img")).not.toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("chưa nghiệm thu");
      expect(
        screen.queryByRole("button", { name: "Yêu cầu dừng công việc" }),
      ).not.toBeInTheDocument();
    },
  );

  it.each(["admission_unknown", "runtime_unknown"])(
    "%s hướng dẫn đối soát và không có nút chạy lại",
    async (state) => {
      mock.getTask.mockResolvedValue(task({ state, output: null }));
      render(await taskPage());
      expect(
        screen.getByText(/Chưa đủ bằng chứng về lần chạy này/),
      ).toBeVisible();
      expect(screen.getByText(/Không gửi lại cùng công việc/)).toBeVisible();
      expect(
        screen.queryByRole("button", {
          name: /thử lại|chạy lại|gửi lại|retry/i,
        }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Yêu cầu dừng công việc" }),
      ).toBeEnabled();
      expect(screen.getByRole("button", { name: "Cập nhật" })).toBeEnabled();
    },
  );

  it("binding hết hạn ghi rõ hết hạn, không còn thao tác xác nhận/thu hồi", async () => {
    mock.listBindings.mockResolvedValue([
      { id: BINDING, state: "expired", senderId: null, chatId: null },
    ]);
    render(await tasksPage());
    expect(screen.getByText("Mã liên kết đã hết hạn")).toBeVisible();
    expect(
      screen.queryByText("Đang chờ tin nhắn chứa mã"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Xác nhận và cho phép giao việc" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Thu hồi liên kết" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tạo mã liên kết Telegram" }),
    ).toBeEnabled();
  });

  it("nonce chỉ xuất hiện từ action state mới; tạo mã thất bại không giữ mã cũ trên UI", async () => {
    const token = "n".repeat(43);
    mock.startPairing.mockResolvedValueOnce({
      error: null,
      token,
      expiresAt: "2026-12-06T00:10:00Z",
    });
    render(<PairingForm submitAction={mock.startPairing.bind(null, WS)} />);
    expect(screen.queryByText(/\/start /)).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Tạo mã liên kết Telegram" }),
    );
    expect(await screen.findByText(`/start ${token}`)).toBeVisible();
    mock.startPairing.mockResolvedValueOnce({ error: "Chưa tạo được mã mới." });
    fireEvent.click(
      screen.getByRole("button", { name: "Tạo mã liên kết Telegram" }),
    );
    expect(await screen.findByText("Chưa tạo được mã mới.")).toBeVisible();
    expect(screen.queryByText(`/start ${token}`)).not.toBeInTheDocument();
  });

  it("xác nhận yêu cầu checkbox chủ động và gửi đúng consent=yes", async () => {
    const consentText =
      "Tôi xác nhận đúng tài khoản Telegram và phạm vi giao việc.";
    render(
      <ConfirmBindingForm
        submitAction={mock.confirmBinding.bind(null, WS, BINDING)}
        consentText={consentText}
      />,
    );
    const checkbox = screen.getByRole("checkbox", { name: consentText });
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toBeRequired();
    fireEvent.click(
      screen.getByRole("button", { name: "Xác nhận và cho phép giao việc" }),
    );
    expect(mock.confirmBinding).not.toHaveBeenCalled();
    fireEvent.click(checkbox);
    fireEvent.click(
      screen.getByRole("button", { name: "Xác nhận và cho phép giao việc" }),
    );
    await waitFor(() => expect(mock.confirmBinding).toHaveBeenCalledOnce());
    const [workspaceId, bindingId, , data] = mock.confirmBinding.mock.calls[0]!;
    expect({ workspaceId, bindingId }).toEqual({
      workspaceId: WS,
      bindingId: BINDING,
    });
    expect((data as FormData).get("consent")).toBe("yes");
  });

  describe("ConfirmBindingForm: lỗi hiện đúng ô (FE-FORM-001/002)", () => {
    const consentText = "Tôi xác nhận đúng tài khoản Telegram.";
    const confirmBtn = () =>
      screen.getByRole("button", { name: "Xác nhận và cho phép giao việc" });
    const checkbox = () =>
      screen.getByRole("checkbox", { name: consentText }) as HTMLInputElement;
    const renderForm = () =>
      render(
        <ConfirmBindingForm
          submitAction={mock.confirmBinding.bind(null, WS, BINDING)}
          consentText={consentText}
        />,
      );

    it("chưa có lỗi: ô không có aria-invalid / aria-describedby", () => {
      renderForm();
      expect(checkbox()).not.toHaveAttribute("aria-invalid");
      expect(checkbox()).not.toHaveAttribute("aria-describedby");
    });

    it("schema chặn ở CLIENT khi giá trị ô không phải 'yes' (jsdom bỏ qua `required` khi gửi bằng sự kiện submit): action KHÔNG được gọi, lỗi hiện đúng ô", async () => {
      renderForm();
      // Giá trị ô bị đổi khỏi "yes" (vd DOM bị can thiệp): luật dùng chung phải chặn trước khi gửi.
      // Đặt SAU click: React khôi phục `value` của ô theo props sau mỗi sự kiện change.
      fireEvent.click(checkbox());
      checkbox().value = "on";
      const form = checkbox().form;
      expect(form).not.toBeNull();
      fireEvent.submit(form!);
      await waitFor(() =>
        expect(checkbox()).toHaveAttribute("aria-invalid", "true"),
      );
      expect(checkbox()).toHaveAccessibleDescription(
        "Hãy kiểm tra danh tính và xác nhận phạm vi giao việc trước khi liên kết.",
      );
      expect(mock.confirmBinding).not.toHaveBeenCalled();
    });

    it("server từ chối theo ô: ô đánh dấu sai và được mô tả bởi đúng thông điệp", async () => {
      const MSG = "Hãy kiểm tra danh tính và xác nhận phạm vi giao việc.";
      mock.confirmBinding.mockResolvedValueOnce({
        error: MSG,
        fieldErrors: { consent: MSG },
      });
      renderForm();
      fireEvent.click(checkbox());
      fireEvent.click(confirmBtn());
      await waitFor(() =>
        expect(checkbox()).toHaveAttribute("aria-invalid", "true"),
      );
      expect(checkbox()).toHaveAccessibleDescription(MSG);
      // đồng ý là hành động chủ động: sau lỗi server phải tích lại, không giữ ô tích
      expect(checkbox().checked).toBe(false);
    });

    it("lỗi chung từ server (liên kết đã hết hạn): ô chỉ được MÔ TẢ, không đánh dấu sai", async () => {
      const MSG = "Không tìm thấy công việc hoặc liên kết này.";
      mock.confirmBinding.mockResolvedValueOnce({ error: MSG });
      renderForm();
      fireEvent.click(checkbox());
      fireEvent.click(confirmBtn());
      await waitFor(() => expect(checkbox()).toHaveAccessibleDescription(MSG));
      expect(checkbox()).not.toHaveAttribute("aria-invalid");
      expect(screen.getByRole("status")).toHaveTextContent(MSG);
    });

    it("thành công: hiện 'Đã ghi nhận.' và không có lỗi", async () => {
      renderForm();
      fireEvent.click(checkbox());
      fireEvent.click(confirmBtn());
      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("Đã ghi nhận."),
      );
      expect(checkbox()).not.toHaveAttribute("aria-invalid");
    });
  });

  it("member không đọc trang owner dù biết task ID; không gọi dịch vụ lấy kết quả", async () => {
    mock.requireWorkspace.mockResolvedValue({
      user: { id: "member" },
      workspace: { id: WS, role: "member" },
    });
    await expect(taskPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mock.getTask).not.toHaveBeenCalled();
  });
});
