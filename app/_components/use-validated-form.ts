"use client";

import { useState, type FormEvent } from "react";
import type { ZodMiniType } from "zod/mini";

import { formFields, parseForm, type FieldErrors } from "./form-schema";

export interface ClientFormErrors {
  fieldErrors: FieldErrors;
  formError?: string;
}

/**
 * FormData như trình duyệt và React dựng cho một lần gửi: dữ liệu của form cộng `name`/`value` của nút gửi
 * (nếu có tên và không bị vô hiệu). Dựng thủ công thay vì `new FormData(form, submitter)`: hai đối số là API
 * chuẩn nhưng mô hình DOM của CodeQL coi đối số thứ hai là thừa (cảnh báo js/superfluous-trailing-arguments).
 */
function formDataOf(
  form: HTMLFormElement,
  submitter: HTMLElement | undefined,
): FormData {
  const fd = new FormData(form);
  if (
    (submitter instanceof HTMLButtonElement ||
      submitter instanceof HTMLInputElement) &&
    submitter.name !== "" &&
    !submitter.disabled
  )
    fd.append(submitter.name, submitter.value);
  return fd;
}

/**
 * Kiểm FormData bằng schema DÙNG CHUNG với server action TRƯỚC khi gửi (FE-FORM-001). Gắn vào `onSubmit` của
 * `<form action={serverAction}>`: sai thì `preventDefault()` — action không chạy (không tốn một vòng tới server) và
 * React không đặt lại form, nên người dùng giữ nguyên nội dung đã gõ; đúng thì để action chạy như thường.
 *
 * Giữ nguyên `action={...}` của form (không bọc) để không mất progressive enhancement của server action.
 * Đầu vào lấy bằng `formFields(form, keys)` trên dữ liệu form kèm giá trị nút gửi — CÙNG cách React dựng dữ liệu
 * cho action và CÙNG cách server lấy, nên hai phía thấy cùng một giá trị (khoá lặp, tệp, trường thừa, giá trị
 * của nút gửi có `name`). Nút gửi có `formaction` riêng đi tới action khác nên không kiểm ở đây (và không đụng
 * tới lỗi client đang hiện).
 */
export function useValidatedForm<S extends ZodMiniType>(
  schema: S,
  keys: readonly string[],
) {
  const [clientErrors, setClientErrors] = useState<
    ClientFormErrors | undefined
  >();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    // Sự kiện submit của React nổi bọt qua cả portal: chỉ kiểm lần gửi CỦA CHÍNH form này.
    if (e.target !== e.currentTarget) return;
    const submitter =
      (e.nativeEvent as Partial<SubmitEvent>).submitter ?? undefined;
    if (submitter?.hasAttribute("formaction")) return;
    const parsed = parseForm(
      schema,
      formFields(formDataOf(e.currentTarget, submitter), keys),
    );
    if (parsed.ok) {
      // Lỗi client cũ không còn đúng: xoá ngay, không để hiện lại trong lúc chờ server.
      setClientErrors(undefined);
      return;
    }
    e.preventDefault();
    setClientErrors({
      fieldErrors: parsed.fieldErrors,
      formError: parsed.formError,
    });
  }
  return { onSubmit, clientErrors };
}
