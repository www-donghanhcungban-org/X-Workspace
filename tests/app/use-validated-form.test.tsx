// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import * as z from "zod/mini";

import { useValidatedForm } from "@/app/_components/use-validated-form";

// FE-FORM-001: hook kiểm client dùng CÙNG cách dựng đầu vào như React/server (kể cả giá trị nút gửi có `name`).
const schema = z.object({
  title: z.string().check(z.minLength(1, "Cần tiêu đề")),
  intent: z.string().check(z.minLength(1, "Chọn hành động")),
});

function Harness({ onAction }: { onAction: (fd: FormData) => void }) {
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
      <button type="submit" formAction={onAction} name="other" value="x">
        Nút khác
      </button>
      <p role="status">
        {clientErrors ? Object.values(clientErrors.fieldErrors).join("|") : ""}
      </p>
    </form>
  );
}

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
});
