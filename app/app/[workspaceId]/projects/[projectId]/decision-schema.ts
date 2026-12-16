import * as z from "zod/mini";

import {
  DECISION_TEXT_MESSAGE,
  MAX_DECISION_TEXT,
  normalizeDecisionText,
} from "@/src/knowledge/limits";

/**
 * Schema form "Ghi quyết định" ở trang dự án — IMPORT Ở CẢ CLIENT (`forms.tsx`) VÀ SERVER (`actions.ts`)
 * (FE-FORM-001). Luật và thông điệp khớp `services.knowledge.recordDecision` (cùng hằng số, cùng chuẩn hoá); dịch vụ
 * vẫn tự kiểm lại. Những gì chỉ dịch vụ biết (nguồn có thật không, quyết định bị thay còn hiệu lực không) KHÔNG kiểm
 * ở đây. Bí danh dùng lại `aliasFormSchema` của trang Tài liệu.
 *
 * Mỗi check có thông điệp riêng; độ dài đếm theo `String.length` (UTF-16) như dịch vụ nên dùng `refine`, không dùng `.max`.
 */
export const SOURCE_REQUIRED_MESSAGE = "Chọn bằng chứng nguồn";

export const decisionFormSchema = z.object({
  text: z.string("Nội dung quyết định phải là văn bản").check(
    z.overwrite(normalizeDecisionText),
    z.minLength(1, DECISION_TEXT_MESSAGE),
    z.refine((s) => s.length <= MAX_DECISION_TEXT, DECISION_TEXT_MESSAGE),
  ),
  source: z
    .string(SOURCE_REQUIRED_MESSAGE)
    .check(z.minLength(1, SOURCE_REQUIRED_MESSAGE)),
  // Rỗng = không thay quyết định nào (ô chỉ có khi trang có quyết định đang hiệu lực).
  supersedes: z.string("Quyết định bị thay phải là văn bản"),
});
export const DECISION_FORM_KEYS = ["text", "source", "supersedes"] as const;
