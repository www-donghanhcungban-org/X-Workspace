"use client";

import { useState, type FormEvent } from "react";
import type { ZodMiniType } from "zod/mini";

import { formFields, parseForm, type FieldErrors } from "./form-schema";

export interface ClientFormErrors {
  fieldErrors: FieldErrors;
  formError?: string;
}

/**
 * Kiểm FormData bằng schema DÙNG CHUNG với server action TRƯỚC khi gửi (FE-FORM-001). Gắn vào `onSubmit` của
 * `<form action={serverAction}>`: sai thì `preventDefault()` — action không chạy (không tốn một vòng tới server) và
 * React không đặt lại form, nên người dùng giữ nguyên nội dung đã gõ; đúng thì để action chạy như thường.
 *
 * Giữ nguyên `action={...}` của form (không bọc) để không mất progressive enhancement của server action.
 * Đầu vào lấy bằng `formFields(form, keys)` — CÙNG cách server lấy, nên hai phía thấy cùng một giá trị
 * (khoá lặp, tệp, trường thừa).
 */
export function useValidatedForm<S extends ZodMiniType>(
  schema: S,
  keys: readonly string[],
) {
  const [clientErrors, setClientErrors] = useState<
    ClientFormErrors | undefined
  >();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    const parsed = parseForm(
      schema,
      formFields(new FormData(e.currentTarget), keys),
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
