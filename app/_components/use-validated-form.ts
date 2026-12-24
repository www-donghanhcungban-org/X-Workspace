"use client";

import { useState, type FormEvent } from "react";
import type { ZodMiniType } from "zod/mini";

import {
  formFields,
  keptFields,
  parseForm,
  type FieldErrors,
} from "./form-schema";

export interface ClientFormErrors {
  fieldErrors: FieldErrors;
  formError?: string;
}

/**
 * FormData CHÍNH XÁC như React dựng cho action: `new FormData(form, submitter)` (API chuẩn; trình duyệt tự thêm
 * `name`/`value` của nút gửi đúng vị trí DOM, `name.x`/`name.y` của `<input type="image">`, bỏ nút bị vô hiệu kể
 * cả qua `<fieldset disabled>`). Không dựng thủ công vì sẽ lệch ở khoá lặp, nút ảnh và fieldset.
 * Gọi qua `Reflect.construct`: mô hình DOM của CodeQL chỉ biết hàm dựng một đối số nên báo nhầm
 * js/superfluous-trailing-arguments cho lời gọi `new` hai đối số.
 */
function formDataOf(
  form: HTMLFormElement,
  submitter: HTMLElement | undefined,
): FormData {
  return Reflect.construct(FormData, [form, submitter ?? null]) as FormData;
}

/**
 * Kiểm FormData bằng schema DÙNG CHUNG với server action TRƯỚC khi gửi (FE-FORM-001). Gắn vào `onSubmit` của
 * `<form action={serverAction}>`: sai thì `preventDefault()` — action không chạy (không tốn một vòng tới server) và
 * React không đặt lại form, nên người dùng giữ nguyên nội dung đã gõ; đúng thì để action chạy như thường.
 *
 * Giữ nguyên `action={...}` của form (không bọc) để không mất progressive enhancement của server action.
 * Đầu vào lấy bằng `formFields(new FormData(form, submitter), keys)` — CÙNG cách React dựng dữ liệu cho action
 * và CÙNG cách server lấy, nên hai phía thấy cùng một giá trị (khoá lặp, tệp, trường thừa, giá trị của nút gửi
 * có `name`). Nút gửi có `formaction` riêng đi tới action khác nên không kiểm ở đây (và không đụng
 * tới lỗi client đang hiện).
 */
export function useValidatedForm<S extends ZodMiniType>(
  schema: S,
  keys: readonly string[],
) {
  const [clientErrors, setClientErrors] = useState<
    ClientFormErrors | undefined
  >();
  const [values, setValues] = useState<Readonly<Record<string, string>>>();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    // Sự kiện submit của React nổi bọt qua cả portal: chỉ kiểm lần gửi CỦA CHÍNH form này.
    if (e.target !== e.currentTarget) return;
    const submitter =
      (e.nativeEvent as Partial<SubmitEvent>).submitter ?? undefined;
    const fields = formFields(formDataOf(e.currentTarget, submitter), keys);
    // Giữ lại những gì người dùng đã gõ (trừ trường bí mật): React 19 đặt lại form khi action xong, kể cả khi server
    // trả lỗi — form đặt giá trị này làm `defaultValue` để lần đặt lại khôi phục chứ không xoá trắng (WCAG 3.3.7).
    // Cập nhật cả khi nút gửi có `formaction` riêng (React vẫn đặt lại form sau action của nút đó).
    // Bí mật do schema khai bằng `secretField` (AUD-A11Y-011), không phụ thuộc `type` của ô lúc gửi.
    setValues(withoutPasswords(e.currentTarget, keptFields(schema, fields)));
    // Nút gửi có `formaction` riêng đi tới action khác: không kiểm bằng schema của form này.
    if (submitter?.hasAttribute("formaction")) return;
    const parsed = parseForm(schema, fields);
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
  return { onSubmit, clientErrors, values };
}

/**
 * Lớp đỡ thứ hai, KHÔNG thay cho `secretField`: ô đang là `type="password"` mà schema quên khai cũng không được giữ.
 * Không bắt được ô chữ/textarea hay ô đã bị nút "hiện mật khẩu" đổi `type` — những ô đó chỉ schema mới biết.
 */
function withoutPasswords(
  form: HTMLFormElement,
  fields: Record<string, string>,
): Record<string, string> {
  const secret = new Set<string>();
  for (const el of Array.from(form.elements))
    if (el instanceof HTMLInputElement && el.type === "password")
      secret.add(el.name);
  return Object.fromEntries(
    Object.entries(fields).filter(([k]) => !secret.has(k)),
  );
}
