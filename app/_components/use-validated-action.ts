"use client";

import { useState } from "react";
import type { z } from "zod";

import { parseForm, type FieldErrors } from "./form-schema";

/**
 * Kiểm FormData bằng schema DÙNG CHUNG với server action TRƯỚC khi gửi (FE-FORM-001): sai thì không gọi action,
 * trả `clientErrors` theo từng trường ngay (không tốn một vòng tới server); đúng thì gọi `action` như thường.
 * Server vẫn kiểm lại (người dùng có thể bỏ qua client).
 *
 * `toInput` đổi FormData thành đầu vào của schema (mặc định: mọi trường chuỗi của form).
 */
export function useValidatedAction<S extends z.ZodType>(
  schema: S,
  action: (form: FormData) => void,
  toInput: (form: FormData) => unknown = (fd) =>
    Object.fromEntries(
      [...fd.entries()].filter(([, v]) => typeof v === "string"),
    ),
) {
  const [clientErrors, setClientErrors] = useState<FieldErrors | undefined>();
  function submit(form: FormData) {
    const parsed = parseForm(schema, toInput(form));
    if (!parsed.ok) {
      setClientErrors(parsed.fieldErrors);
      return;
    }
    setClientErrors(undefined);
    action(form);
  }
  return { submit, clientErrors };
}
