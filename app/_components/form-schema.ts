import { flattenError, type ZodMiniType, type output } from "zod/mini";

/**
 * Lõi dùng chung của form có schema (FE-FORM-001): CÙNG một schema Zod được import ở component (kiểm trước khi
 * gửi, `useValidatedForm`) và ở server action (`parseForm`), nên hai phía không thể lệch luật. Server vẫn
 * kiểm lại mọi request vì client có thể bị bỏ qua.
 *
 * Module thuần (không React, không DB) để import được từ cả hai phía. Dùng `zod/mini` (gói client nhỏ): schema
 * của form viết bằng `zod/mini`.
 */

/** Lỗi theo từng trường: một thông điệp mỗi trường (đủ cho `aria-describedby`). */
export type FieldErrors<K extends string = string> = Partial<Record<K, string>>;

/** Thông điệp khi schema từ chối mà không chỉ ra trường nào cũng không có thông điệp cấp form. */
export const GENERIC_FORM_ERROR = "Vui lòng kiểm tra lại các trường đã nhập.";

/** Giá trị chuỗi của một trường FormData (trường thiếu hoặc là tệp → chuỗi rỗng). Khoá lặp lấy giá trị ĐẦU. */
export function formString(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
}

/** Gom FormData thành object chuỗi cho schema; chỉ lấy các khoá được yêu cầu (không lọt trường thừa). */
export function formFields<K extends string>(
  form: FormData,
  keys: readonly K[],
): Record<K, string> {
  const out = {} as Record<K, string>;
  for (const k of keys) out[k] = formString(form, k);
  return out;
}

export type ParsedForm<S extends ZodMiniType> =
  | { ok: true; data: output<S> }
  | {
      ok: false;
      /** Lỗi theo từng trường (thông điệp đầu tiên của mỗi trường). */
      fieldErrors: FieldErrors<string>;
      /** Lỗi cấp form (vd `refine` trên cả object, không thuộc trường nào); luôn có nếu `fieldErrors` rỗng. */
      formError?: string;
    };

/**
 * Kiểm `input` bằng `schema`: dữ liệu đã chuẩn hoá hoặc lỗi. Từ chối thì LUÔN có ít nhất một thông điệp để
 * hiện (theo trường hoặc `formError`), không bao giờ trả kết quả lỗi mà người dùng không thấy gì.
 */
export function parseForm<S extends ZodMiniType>(
  schema: S,
  input: unknown,
): ParsedForm<S> {
  const r = schema.safeParse(input);
  if (r.success) return { ok: true, data: r.data };
  const flat = flattenError(r.error) as {
    formErrors: string[];
    fieldErrors: Record<string, string[] | undefined>;
  };
  const fieldErrors: Record<string, string> = {};
  for (const [k, msgs] of Object.entries(flat.fieldErrors)) {
    const msg = msgs?.[0];
    if (msg !== undefined) fieldErrors[k] = msg;
  }
  const formError =
    flat.formErrors[0] ??
    (Object.keys(fieldErrors).length === 0 ? GENERIC_FORM_ERROR : undefined);
  return { ok: false, fieldErrors, formError };
}
