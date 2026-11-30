import { z } from "zod";

import { parseIsoWithOffset } from "@/src/providers/actions";

/**
 * Schema của form đăng bài — IMPORT Ở CẢ CLIENT (component) VÀ SERVER (action), một nguồn sự thật duy nhất
 * (FE-FORM-001). `scheduledAt` ở đây là chuỗi ISO 8601 đã quy đổi (xem `toIso` trong `post-form.tsx`), không
 * phải giá trị thô của `<input type="datetime-local">`.
 */
export const postFormSchema = z.object({
  accountId: z.string().min(1, "Chọn tài khoản"),
  text: z.string().trim().min(1, "Nội dung bài đăng không được rỗng"),
  scheduledAt: z
    .string()
    .optional()
    .refine(
      (v) => v === undefined || v === "" || parseIsoWithOffset(v) !== undefined,
      "Giờ hẹn phải là ISO 8601 đầy đủ kèm múi giờ",
    )
    .refine((v) => {
      if (v === undefined || v === "") return true;
      const ms = parseIsoWithOffset(v);
      return ms === undefined || ms > Date.now();
    }, "Giờ hẹn phải ở tương lai"),
});

export type PostFormFields = z.infer<typeof postFormSchema>;
export type PostFormFieldErrors = Partial<Record<keyof PostFormFields, string>>;

/** Dòng lỗi đầu tiên của mỗi trường — đủ cho `aria-describedby` (một thông điệp mỗi trường). */
export function fieldErrorsOf(error: z.ZodError): PostFormFieldErrors {
  const { fieldErrors } = z.flattenError(error);
  const out: PostFormFieldErrors = {};
  for (const k of Object.keys(fieldErrors) as (keyof typeof fieldErrors)[]) {
    const msg = fieldErrors[k]?.[0];
    if (msg !== undefined) out[k] = msg;
  }
  return out;
}
