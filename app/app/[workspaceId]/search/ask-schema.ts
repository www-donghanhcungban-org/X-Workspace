import * as z from "zod/mini";

import {
  MAX_QUESTION_CHARS,
  QUESTION_MESSAGE,
  normalizeQuestion,
} from "@/src/ai/limits";

/**
 * Schema form hỏi đáp — IMPORT Ở CẢ CLIENT (`ask-form.tsx`) VÀ SERVER (`actions.ts`) (FE-FORM-001). Luật và thông điệp
 * khớp dịch vụ `services.answers` (cùng hằng số, cùng chuẩn hoá); dịch vụ vẫn tự kiểm lại.
 *
 * Độ dài đếm theo `String.length` (UTF-16) như dịch vụ nên dùng `refine`, không dùng `.max` (đếm code point).
 */
export const askFormSchema = z.object({
  question: z.string("Câu hỏi phải là văn bản").check(
    z.overwrite(normalizeQuestion),
    z.minLength(1, QUESTION_MESSAGE),
    z.refine((s) => s.length <= MAX_QUESTION_CHARS, QUESTION_MESSAGE),
  ),
});
export const ASK_FORM_KEYS = ["question"] as const;
