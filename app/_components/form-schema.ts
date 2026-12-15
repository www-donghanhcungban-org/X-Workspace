import { z } from "zod";

/**
 * Lõi dùng chung của form có schema (FE-FORM-001): CÙNG một schema Zod được import ở component (kiểm trước khi
 * gửi, `useValidatedAction`) và ở server action (`parseForm`), nên hai phía không thể lệch luật. Server vẫn
 * kiểm lại mọi request vì client có thể bị bỏ qua.
 *
 * Module thuần (không React, không DB) để import được từ cả hai phía.
 */

/** Lỗi theo từng trường: một thông điệp mỗi trường (đủ cho `aria-describedby`). */
export type FieldErrors<K extends string = string> = Partial<Record<K, string>>;

/** Dòng lỗi đầu tiên của mỗi trường. */
export function fieldErrorsOf<K extends string>(
  error: z.ZodError,
): FieldErrors<K> {
  const { fieldErrors } = z.flattenError(error) as {
    fieldErrors: Record<string, string[] | undefined>;
  };
  const out: Record<string, string> = {};
  for (const [k, msgs] of Object.entries(fieldErrors)) {
    const msg = msgs?.[0];
    if (msg !== undefined) out[k] = msg;
  }
  return out as FieldErrors<K>;
}

/** Giá trị chuỗi của một trường FormData (trường thiếu hoặc là tệp → chuỗi rỗng). */
export function formString(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
}

/** Gom FormData thành object chuỗi cho schema; chỉ lấy các khoá được yêu cầu. */
export function formFields<K extends string>(
  form: FormData,
  keys: readonly K[],
): Record<K, string> {
  const out = {} as Record<K, string>;
  for (const k of keys) out[k] = formString(form, k);
  return out;
}

export type ParsedForm<S extends z.ZodType> =
  | { ok: true; data: z.output<S> }
  | { ok: false; fieldErrors: FieldErrors<string> };

/** Kiểm `input` bằng `schema`: dữ liệu đã chuẩn hoá hoặc lỗi theo từng trường. */
export function parseForm<S extends z.ZodType>(
  schema: S,
  input: unknown,
): ParsedForm<S> {
  const r = schema.safeParse(input);
  return r.success
    ? { ok: true, data: r.data }
    : { ok: false, fieldErrors: fieldErrorsOf(r.error) };
}
