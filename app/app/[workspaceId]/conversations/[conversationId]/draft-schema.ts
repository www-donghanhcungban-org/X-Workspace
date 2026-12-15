import * as z from "zod/mini";

import {
  DRAFT_TEXT_MESSAGE,
  MAX_DRAFT_CHARS,
  normalizeDraftText,
} from "@/src/actions/limits";

/**
 * Schema form soạn/sửa nháp — IMPORT Ở CẢ CLIENT (`forms.tsx`) VÀ SERVER (`actions.ts`) (FE-FORM-001). Luật và
 * thông điệp khớp dịch vụ nháp (`services.drafts`, cùng hằng số, cùng chuẩn hoá); dịch vụ vẫn tự kiểm lại. Chỉ ô
 * `text` do người nhập: `draftId` và `baseVersion` là trường ẩn do trang đặt, không đi qua schema (dịch vụ kiểm
 * quyền, phiên bản, xung đột).
 *
 * Độ dài đếm theo `String.length` (UTF-16) như dịch vụ nên dùng `refine`, không dùng `.max` (đếm code point).
 */
export const draftFormSchema = z.object({
  text: z.string("Nội dung phải là văn bản").check(
    z.overwrite(normalizeDraftText),
    z.minLength(1, DRAFT_TEXT_MESSAGE),
    z.refine((s) => s.length <= MAX_DRAFT_CHARS, DRAFT_TEXT_MESSAGE),
  ),
});
export const DRAFT_FORM_KEYS = ["text"] as const;
