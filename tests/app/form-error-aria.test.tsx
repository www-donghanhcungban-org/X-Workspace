// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

// FE-FORM-002: mọi form có ô nhập gắn lỗi vào ô bằng aria-invalid + aria-describedby (WCAG 3.3.1).
// Mỗi module action được thay bằng bản luôn trả lỗi đúng hình dạng state của form đó.
const MSG = "Lỗi thử nghiệm: kiểm tra lại giá trị đã nhập";
const textErr = async () => ({ error: MSG });
const flagErr = async () => ({ message: MSG, error: true, runs: 1 });

vi.mock("@/app/app/[workspaceId]/connections/actions", () => ({
  addConnectionAction: textErr,
  addAccountAction: textErr,
  setWebhookSecretAction: textErr,
}));
vi.mock("@/app/app/[workspaceId]/documents/actions", () => ({
  addAliasAction: flagErr,
  createProjectAction: flagErr,
  importDocumentAction: flagErr,
  removeAliasAction: flagErr,
}));
vi.mock("@/app/app/[workspaceId]/projects/[projectId]/actions", () => ({
  addAliasAction: flagErr,
  recordDecisionAction: flagErr,
  removeAliasAction: flagErr,
}));
vi.mock("@/app/app/[workspaceId]/conversations/actions", () => ({
  cancelActionAction: flagErr,
  discardDraftAction: flagErr,
  proposeDraftAction: flagErr,
  requestSendAction: flagErr,
  resolveUnknownAction: flagErr,
  saveDraftAction: flagErr,
}));
vi.mock("@/app/app/[workspaceId]/actions", () => ({
  setRetentionAction: async () => ({ error: MSG, saved: false }),
  setAiCloudAction: async () => ({ error: MSG, saved: false }),
}));
vi.mock("@/app/app/[workspaceId]/search/actions", () => ({
  askAction: async () => ({
    answer: null,
    message: MSG,
    error: true,
    citations: [],
    runs: 1,
  }),
}));
vi.mock("@/app/app/[workspaceId]/retail/import/actions", () => ({
  importRetailCsvAction: async () => ({
    status: "error",
    message: MSG,
    errors: [],
    errorCount: 0,
    runs: 1,
  }),
}));
vi.mock("@/app/app/account/actions", () => ({
  deleteAccountAction: textErr,
}));
vi.mock("@/app/app/[workspaceId]/tasks/actions", () => ({
  cancelTaskAction: textErr,
  confirmBindingAction: textErr,
  revokeBindingAction: textErr,
  startPairingAction: textErr,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined }),
}));

const connections = await import("@/app/app/[workspaceId]/connections/forms");
const documents = await import("@/app/app/[workspaceId]/documents/forms");
const projects =
  await import("@/app/app/[workspaceId]/projects/[projectId]/forms");
const conversations =
  await import("@/app/app/[workspaceId]/conversations/[conversationId]/forms");
const { RetentionForm } =
  await import("@/app/app/[workspaceId]/retention-form");
const { AskForm } = await import("@/app/app/[workspaceId]/search/ask-form");
const retail = await import("@/app/app/[workspaceId]/retail/import/forms");
const { DeleteAccountForm } =
  await import("@/app/app/account/delete-account-form");
const tasks = await import("@/app/app/[workspaceId]/tasks/forms");

const W = "ws-1";
const cases: Array<[string, () => ReactElement]> = [
  [
    "AddConnectionForm",
    () => (
      <connections.AddConnectionForm
        workspaceId={W}
        providers={[{ id: "demo", label: "Demo" }]}
      />
    ),
  ],
  [
    "WebhookSecretForm",
    () => <connections.WebhookSecretForm workspaceId={W} connectionId="c1" />,
  ],
  [
    "AddAccountForm",
    () => (
      <connections.AddAccountForm
        workspaceId={W}
        connectionId="c1"
        platforms={["facebook"]}
      />
    ),
  ],
  [
    "documents.AliasForm",
    () => (
      <documents.AliasForm workspaceId={W} projectId="p1" projectName="Dự án" />
    ),
  ],
  ["documents.ImportForm", () => <documents.ImportForm workspaceId={W} />],
  ["documents.ProjectForm", () => <documents.ProjectForm workspaceId={W} />],
  [
    "projects.AliasForm",
    () => <projects.AliasForm workspaceId={W} projectId="p1" />,
  ],
  [
    "projects.DecisionForm",
    () => (
      <projects.DecisionForm
        workspaceId={W}
        projectId="p1"
        sources={[{ id: "s1", label: "Nguồn 1" }]}
        active={[{ id: "a1", label: "Quyết định 1" }]}
      />
    ),
  ],
  [
    "DraftEditor",
    () => (
      <conversations.DraftEditor
        workspaceId={W}
        conversationId="cv1"
        draft={null}
      />
    ),
  ],
  [
    "RetentionForm",
    () => <RetentionForm workspaceId={W} days={null} forever={false} />,
  ],
  ["AskForm", () => <AskForm workspaceId={W} />],
  ["retail.ImportForm", () => <retail.ImportForm workspaceId={W} />],
  ["DeleteAccountForm", () => <DeleteAccountForm />],
  [
    "ConfirmBindingForm",
    () => (
      <tasks.ConfirmBindingForm
        workspaceId={W}
        bindingId="b1"
        consentText="Tôi đồng ý"
      />
    ),
  ],
];

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const isControl = (el: HTMLElement): el is Control =>
  el instanceof HTMLInputElement ||
  el instanceof HTMLSelectElement ||
  el instanceof HTMLTextAreaElement;

/** Số ô nhập hiện (không tính hidden) mỗi form PHẢI có, đếm tay từ mã. Một ô mất nhãn thì không còn tìm được qua nhãn → số lệch → test đỏ. */
const EXPECTED_CONTROLS: Record<string, number> = {
  AddConnectionForm: 3, // nguồn, nhãn, khoá API
  WebhookSecretForm: 1,
  AddAccountForm: 3, // nền tảng, mã tài khoản, tên hiển thị
  "documents.AliasForm": 1,
  "documents.ImportForm": 2, // tiêu đề, nội dung
  "documents.ProjectForm": 1,
  "projects.AliasForm": 1,
  "projects.DecisionForm": 3, // nội dung, nguồn, thay quyết định (có `active`)
  DraftEditor: 1,
  RetentionForm: 2, // số ngày, giữ vô thời hạn
  AskForm: 1,
  "retail.ImportForm": 2, // loại dữ liệu, tệp
  DeleteAccountForm: 2, // mật khẩu, xác nhận
  ConfirmBindingForm: 1,
};

/** Mọi ô nhập hiện của form, lấy qua nhãn; số ô được đối chiếu với EXPECTED_CONTROLS nên ô thiếu nhãn không thể lọt. */
const labelledControls = (): Control[] =>
  screen.getAllByLabelText(/.+/).filter(isControl);

it("bảng EXPECTED_CONTROLS phủ đúng các ca", () => {
  expect(Object.keys(EXPECTED_CONTROLS).sort()).toEqual(
    cases.map(([name]) => name).sort(),
  );
});

describe.each(cases)("%s (FE-FORM-002)", (name, make) => {
  it("chưa có lỗi: ô nhập không có aria-invalid / aria-describedby", () => {
    render(make());
    const controls = labelledControls();
    expect(controls).toHaveLength(EXPECTED_CONTROLS[name]!);
    for (const c of controls) {
      expect(c).not.toHaveAttribute("aria-invalid");
      expect(c).not.toHaveAttribute("aria-describedby");
    }
  });

  it("có lỗi: mọi ô nhập có aria-invalid=true và được mô tả bởi đúng thông điệp lỗi", async () => {
    render(make());
    const controls = labelledControls();
    expect(controls).toHaveLength(EXPECTED_CONTROLS[name]!);
    const form = controls[0]!.form;
    expect(form).not.toBeNull();
    fireEvent.submit(form!);
    // toHaveAccessibleDescription theo aria-describedby tới phần tử thật: id sai/thiếu thì mô tả rỗng.
    await waitFor(() =>
      expect(controls[0]).toHaveAccessibleDescription(
        expect.stringContaining(MSG),
      ),
    );
    for (const c of controls) {
      expect(c).toHaveAttribute("aria-invalid", "true");
      expect(c).toHaveAccessibleDescription(expect.stringContaining(MSG));
    }
    // mọi ô trỏ cùng một phần tử lỗi
    expect(
      new Set(controls.map((c) => c.getAttribute("aria-describedby"))).size,
    ).toBe(1);
  });
});

describe("id thông điệp lỗi duy nhất theo từng form (nhiều form cùng loại trên một trang)", () => {
  it("hai AddAccountForm: gửi form A không làm form B bị mô tả bởi lỗi của A", async () => {
    render(
      <>
        <connections.AddAccountForm
          workspaceId={W}
          connectionId="c1"
          platforms={["facebook"]}
        />
        <connections.AddAccountForm
          workspaceId={W}
          connectionId="c2"
          platforms={["facebook"]}
        />
      </>,
    );
    const ids = screen.getAllByLabelText("Tên hiển thị") as HTMLInputElement[];
    expect(ids).toHaveLength(2);
    const [a, b] = ids as [HTMLInputElement, HTMLInputElement];
    fireEvent.submit(a.form!);
    await waitFor(() =>
      expect(a).toHaveAccessibleDescription(expect.stringContaining(MSG)),
    );
    // Nếu hai form dùng chung id, ô của B sẽ được mô tả bởi thông điệp của A dù B chưa gửi.
    expect(b).not.toHaveAttribute("aria-invalid");
    expect(b).not.toHaveAccessibleDescription(expect.stringContaining(MSG));
    fireEvent.submit(b.form!);
    await waitFor(() =>
      expect(b).toHaveAccessibleDescription(expect.stringContaining(MSG)),
    );
    expect(a.getAttribute("aria-describedby")).not.toBe(
      b.getAttribute("aria-describedby"),
    );
  });
});
