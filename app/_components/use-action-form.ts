"use client";

import { useId } from "react";
import type { ZodMiniType } from "zod/mini";

import { shownFormErrors, type FieldErrors } from "./form-schema";
import { useValidatedForm } from "./use-validated-form";

/** Kết quả lần chạy server action gần nhất, đã chuẩn hoá để mọi họ form dùng chung. */
export interface ActionOutcome {
  /** `idle`: chưa chạy; `ok`: thành công; `error`: bị từ chối. */
  status: "idle" | "ok" | "error";
  /** Lỗi không thuộc ô nào (dịch vụ/quyền/quá giới hạn); chỉ hiện khi không có lỗi theo ô. */
  error: string | null;
  fieldErrors?: FieldErrors;
  formError?: string;
}

/** Trạng thái `FormActionState` (Tài liệu, Dự án) ở dạng dùng chung của `useActionForm`. */
export const outcomeOfRuns = (s: {
  runs: number;
  error: boolean;
  message: string | null;
  fieldErrors?: FieldErrors;
  formError?: string;
}): ActionOutcome => ({
  status: s.runs === 0 ? "idle" : s.error ? "error" : "ok",
  error: s.error ? s.message : null,
  fieldErrors: s.fieldErrors,
  formError: s.formError,
});

/**
 * Trạng thái hiển thị chung cho form dùng `useActionState` (FE-FORM-001/002): kiểm client bằng schema dùng chung với
 * server action, gộp với lỗi server, id duy nhất theo từng form (một trang có thể có nhiều form cùng loại) và giá
 * trị đã gõ để khôi phục khi server từ chối (React 19 đặt lại form khi action xong, kể cả khi trả lỗi — D-149).
 *
 * - `fe` / `general`: lỗi theo ô và lỗi chung đang hiện (lỗi chung chỉ MÔ TẢ các ô, không đánh dấu sai).
 * - `clientFieldErrors`: lỗi từ lần kiểm client gần nhất, để form có kiểm tra bổ sung phân biệt với lỗi server cũ.
 * - `settled`: đã có kết quả của server cho lần gửi gần nhất và không còn lỗi client — lúc đó mới được hiện lời báo
 *   thành công.
 * - `kept`: giá trị đặt làm `defaultValue` (chỉ sau lỗi server, bỏ trường khai `secretField` trong schema). `<select>` PHẢI có `key` theo giá
 *   trị này: React bỏ qua đổi `defaultValue` của `<select>` đã gắn vào trang.
 */
export function useActionForm(
  schema: ZodMiniType,
  keys: readonly string[],
  outcome: ActionOutcome,
  pending: boolean,
) {
  const base = useId();
  const { onSubmit, clientErrors, values } = useValidatedForm(schema, keys);
  const { fieldErrors, general } = shownFormErrors({
    client: clientErrors,
    server: outcome,
    pending,
    displayKeys: keys,
  });
  return {
    onSubmit,
    fe: fieldErrors,
    clientFieldErrors: clientErrors?.fieldErrors,
    general,
    settled:
      clientErrors === undefined && !pending && outcome.status !== "idle",
    kept: outcome.status === "error" ? values : undefined,
    statusId: `${base}status`,
    idOf: (key: string) => `${base}${key}`,
  };
}
