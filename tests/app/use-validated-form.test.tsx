// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { describe, expect, it, vi } from "vitest";
import * as z from "zod/mini";

import { secretField } from "@/app/_components/form-schema";
import { useValidatedForm } from "@/app/_components/use-validated-form";

// FE-FORM-001: hook kiểm client dùng CÙNG cách dựng đầu vào như React/server (kể cả giá trị nút gửi có `name`).
const schema = z.object({
  title: z.string().check(z.minLength(1, "Cần tiêu đề")),
  intent: z.string().check(z.minLength(1, "Chọn hành động")),
});

function Harness({
  onAction,
  inner,
}: {
  onAction: (fd: FormData) => void;
  inner?: (fd: FormData) => void;
}) {
  const { onSubmit, clientErrors } = useValidatedForm(schema, [
    "title",
    "intent",
  ]);
  return (
    <form action={onAction} onSubmit={onSubmit}>
      <label>
        Tiêu đề
        <input name="title" />
      </label>
      <button type="submit" name="intent" value="publish">
        Đăng
      </button>
      <button type="submit" formAction={onAction}>
        Nút khác
      </button>
      <p role="status">
        {clientErrors ? Object.values(clientErrors.fieldErrors).join("|") : ""}
      </p>
      {inner
        ? createPortal(
            <form action={inner} aria-label="Form trong portal">
              <button type="submit">Gửi form trong</button>
            </form>,
            document.body,
          )
        : null}
    </form>
  );
}

// Cùng schema nhưng DOM có khoá lặp / nút ảnh / fieldset: hook phải thấy ĐÚNG những gì React gửi cho action.
function DomCases({
  onAction,
  variant,
}: {
  onAction: (fd: FormData) => void;
  variant: "dup" | "input" | "fieldset";
}) {
  const { onSubmit, clientErrors } = useValidatedForm(schema, [
    "title",
    "intent",
  ]);
  return (
    <form action={onAction} onSubmit={onSubmit}>
      <input name="title" defaultValue="Bài" aria-label="Tiêu đề" />
      {variant === "dup" ? (
        <>
          <button type="submit" name="intent" value="publish">
            Đăng
          </button>
          <input type="hidden" name="intent" value="" />
        </>
      ) : null}
      {variant === "input" ? (
        <input type="submit" name="intent" value="Lưu" />
      ) : null}
      {variant === "fieldset" ? (
        <fieldset disabled>
          <button type="submit" name="intent" value="publish">
            Đăng
          </button>
        </fieldset>
      ) : null}
      <p role="status">
        {clientErrors ? Object.values(clientErrors.fieldErrors).join("|") : ""}
      </p>
    </form>
  );
}

describe("useValidatedForm — khớp đúng FormData(form, submitter) của trình duyệt", () => {
  it("khoá lặp: nút name=intent đứng TRƯỚC ô ẩn intent='' — hook thấy giá trị đầu như server, không chặn nhầm", async () => {
    const onAction = vi.fn();
    render(<DomCases onAction={onAction} variant="dup" />);
    fireEvent.click(screen.getByRole("button", { name: "Đăng" }));
    await waitFor(() => expect(onAction).toHaveBeenCalledTimes(1));
    const fd = onAction.mock.calls[0]![0] as FormData;
    expect(fd.getAll("intent")).toEqual(["publish", ""]);
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("<input type=submit name=...>: giá trị được tính như nút bấm", async () => {
    const onAction = vi.fn();
    render(<DomCases onAction={onAction} variant="input" />);
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(onAction).toHaveBeenCalledTimes(1));
    expect((onAction.mock.calls[0]![0] as FormData).get("intent")).toBe("Lưu");
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("nút trong fieldset disabled (gửi bằng requestSubmit(nút)) không đóng góp giá trị: hook chặn đúng như action sẽ thấy", async () => {
    // `button.disabled` vẫn là false khi chỉ fieldset bị vô hiệu, nên bản dựng thủ công sẽ tưởng có intent=publish
    // và cho qua trong khi action (React dùng FormData(form, submitter)) không nhận intent.
    const onAction = vi.fn();
    render(<DomCases onAction={onAction} variant="fieldset" />);
    const form = (screen.getByLabelText("Tiêu đề") as HTMLInputElement).form!;
    const button = screen.getByRole("button", {
      name: "Đăng",
      hidden: true,
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent(
      form,
      new SubmitEvent("submit", {
        bubbles: true,
        cancelable: true,
        submitter: button,
      }),
    );
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Chọn hành động"),
    );
    expect(onAction).not.toHaveBeenCalled();
  });
});

function KeepsValues({ onAction }: { onAction: (fd: FormData) => void }) {
  const { onSubmit, values } = useValidatedForm(schema, ["title", "intent"]);
  return (
    <form action={onAction} onSubmit={onSubmit}>
      <input name="title" aria-label="Tiêu đề" defaultValue={values?.title} />
      <input name="intent" type="hidden" value="x" />
      <input name="secret" type="password" aria-label="Mật khẩu" />
      <button type="submit">Gửi</button>
      <button type="submit" formAction={onAction}>
        Gửi nơi khác
      </button>
      <output aria-label="values">{JSON.stringify(values ?? null)}</output>
    </form>
  );
}

describe("useValidatedForm — giữ giá trị đã gõ khi React đặt lại form", () => {
  it("nút có formaction riêng cũng cập nhật giá trị được giữ (React vẫn đặt lại form sau action của nó)", async () => {
    render(<KeepsValues onAction={vi.fn()} />);
    const title = screen.getByLabelText("Tiêu đề");
    fireEvent.change(title, { target: { value: "v1" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }));
    await waitFor(() =>
      expect(screen.getByLabelText("values")).toHaveTextContent("v1"),
    );
    fireEvent.change(title, { target: { value: "v2" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi nơi khác" }));
    await waitFor(() =>
      expect(screen.getByLabelText("values")).toHaveTextContent("v2"),
    );
  });

  it("trả về giá trị đã gửi theo các khoá khai báo; chưa gửi thì undefined", async () => {
    render(<KeepsValues onAction={vi.fn()} />);
    expect(screen.getByLabelText("values")).toHaveTextContent("null");
    fireEvent.change(screen.getByLabelText("Tiêu đề"), {
      target: { value: "Bài" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }));
    await waitFor(() =>
      expect(screen.getByLabelText("values")).toHaveTextContent(
        JSON.stringify({ title: "Bài", intent: "x" }),
      ),
    );
  });

  it("ô mật khẩu không bao giờ nằm trong giá trị được giữ, kể cả khi khoá có trong danh sách", async () => {
    function Pw({ onAction }: { onAction: (fd: FormData) => void }) {
      const { onSubmit, values } = useValidatedForm(schema, [
        "title",
        "intent",
        "secret",
      ]);
      return (
        <form action={onAction} onSubmit={onSubmit}>
          <input name="title" aria-label="Tiêu đề" />
          <input name="intent" type="hidden" value="x" />
          <input name="secret" type="password" aria-label="Mật khẩu" />
          <button type="submit">Gửi</button>
          <output aria-label="values">{JSON.stringify(values ?? null)}</output>
        </form>
      );
    }
    render(<Pw onAction={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Tiêu đề"), {
      target: { value: "Bài" },
    });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), {
      target: { value: "bi-mat-123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }));
    await waitFor(() =>
      expect(screen.getByLabelText("values")).toHaveTextContent("Bài"),
    );
    expect(screen.getByLabelText("values")).not.toHaveTextContent("bi-mat-123");
    expect(screen.getByLabelText("values")).not.toHaveTextContent("secret");
  });

  it("gửi sai ở client cũng lưu giá trị (người dùng không mất nội dung)", async () => {
    render(<KeepsValues onAction={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Tiêu đề"), {
      target: { value: "" },
    });
    const form = (screen.getByLabelText("Tiêu đề") as HTMLInputElement).form!;
    fireEvent.submit(form);
    await waitFor(() =>
      expect(screen.getByLabelText("values")).toHaveTextContent(
        JSON.stringify({ title: "", intent: "x" }),
      ),
    );
  });
});

// AUD-A11Y-011: bí mật do SCHEMA khai (`secretField`), không suy từ `type` của ô trong DOM.
const secretSchema = z.object({
  label: z.string().check(z.minLength(1, "Cần nhãn")),
  apiKey: secretField(z.string()),
});

function SecretForm({ as }: { as: "textarea" | "text" | "toggle" }) {
  const { onSubmit, values } = useValidatedForm(secretSchema, [
    "label",
    "apiKey",
  ]);
  const [shown, setShown] = useState(false);
  // Cố ý đặt `values.apiKey` làm defaultValue: chỗ duy nhất ngăn rò là `values` không có khoá này.
  const common = {
    name: "apiKey",
    "aria-label": "Khoá API",
    defaultValue: values?.apiKey,
  };
  return (
    <form action={() => undefined} onSubmit={onSubmit}>
      <input name="label" aria-label="Nhãn" defaultValue={values?.label} />
      {as === "textarea" ? (
        <textarea {...common} />
      ) : (
        <input
          {...common}
          type={as === "text" || shown ? "text" : "password"}
        />
      )}
      <button type="button" onClick={() => setShown(true)}>
        Hiện mật khẩu
      </button>
      <button type="submit">Gửi</button>
      <output aria-label="values">{JSON.stringify(values ?? null)}</output>
    </form>
  );
}

describe("useValidatedForm — ô bí mật khai trong schema (AUD-A11Y-011)", () => {
  it.each([
    ["textarea", "Shop A"],
    ["text", "Shop A"],
    ["toggle", "Shop A"],
    // Kiểm client từ chối (nhãn rỗng) cũng không được giữ bí mật.
    ["textarea", ""],
    ["toggle", ""],
  ] as const)(
    "ô dạng %s, nhãn %j: bí mật không vào values lẫn DOM",
    async (as, label) => {
      const { container } = render(<SecretForm as={as} />);
      fireEvent.change(screen.getByLabelText("Nhãn"), {
        target: { value: label },
      });
      fireEvent.change(screen.getByLabelText("Khoá API"), {
        target: { value: "bi-mat-123" },
      });
      if (as === "toggle")
        fireEvent.click(screen.getByRole("button", { name: "Hiện mật khẩu" }));
      fireEvent.click(screen.getByRole("button", { name: "Gửi" }));
      await waitFor(() =>
        expect(screen.getByLabelText("values")).not.toHaveTextContent("null"),
      );
      expect(screen.getByLabelText("values").textContent).toBe(
        JSON.stringify({ label }),
      );
      expect(container.innerHTML).not.toContain("bi-mat-123");
    },
  );
});

describe("useValidatedForm", () => {
  it("giá trị của nút gửi có name được tính (giống React và server), nên không báo thiếu sai", async () => {
    const onAction = vi.fn();
    render(<Harness onAction={onAction} />);
    fireEvent.change(screen.getByLabelText("Tiêu đề"), {
      target: { value: "Bài" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Đăng" }));
    await waitFor(() => expect(onAction).toHaveBeenCalledTimes(1));
    const fd = onAction.mock.calls[0]![0] as FormData;
    expect(fd.get("intent")).toBe("publish");
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("không bấm qua nút có name (gửi bằng sự kiện submit thuần) thì thiếu 'intent' bị báo, action không chạy", async () => {
    const onAction = vi.fn();
    render(<Harness onAction={onAction} />);
    fireEvent.change(screen.getByLabelText("Tiêu đề"), {
      target: { value: "Bài" },
    });
    const form = (screen.getByLabelText("Tiêu đề") as HTMLInputElement).form;
    expect(form).not.toBeNull();
    fireEvent.submit(form!);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Chọn hành động"),
    );
    expect(onAction).not.toHaveBeenCalled();
  });

  it("nút gửi có formaction riêng đi tới action khác: không kiểm bằng schema của form", async () => {
    const onAction = vi.fn();
    render(<Harness onAction={onAction} />);
    // tiêu đề rỗng: nếu bị kiểm thì sẽ báo 'Cần tiêu đề' và không gọi action
    fireEvent.click(screen.getByRole("button", { name: "Nút khác" }));
    await waitFor(() => expect(onAction).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("nút có formaction KHÔNG xoá lỗi client đang hiện (không làm lỗi server cũ hiện lại)", async () => {
    const onAction = vi.fn();
    render(<Harness onAction={onAction} />);
    const form = (screen.getByLabelText("Tiêu đề") as HTMLInputElement).form;
    fireEvent.submit(form!);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Cần tiêu đề"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Nút khác" }));
    await waitFor(() => expect(onAction).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status")).toHaveTextContent("Cần tiêu đề");
  });

  it("form con dựng qua portal: lần gửi của nó không bị hook của form ngoài kiểm hay chặn", async () => {
    const onAction = vi.fn();
    const inner = vi.fn();
    render(<Harness onAction={onAction} inner={inner} />);
    fireEvent.click(screen.getByRole("button", { name: "Gửi form trong" }));
    await waitFor(() => expect(inner).toHaveBeenCalledTimes(1));
    // form ngoài không bị báo lỗi thay cho form trong, và action của nó không chạy
    expect(screen.getByRole("status")).toHaveTextContent("");
    expect(onAction).not.toHaveBeenCalled();
  });
});
