import * as z from "zod/mini";

import { MAX_EVIDENCE_BYTES, evidenceBytes } from "@/src/evidence/limits";
import {
  MAX_NAME,
  nameLengthMessage,
  normalizeName,
} from "@/src/knowledge/limits";

/**
 * Schema ba form ở trang Tài liệu (nhập tài liệu, tạo dự án, thêm bí danh) — IMPORT Ở CẢ CLIENT (`forms.tsx`) VÀ
 * SERVER (`actions.ts`) (FE-FORM-001). Dùng `zod/mini` để gói client nhỏ. Luật và thông điệp khớp dịch vụ
 * (`services.evidence.ingest`, `services.knowledge`); dịch vụ vẫn tự kiểm lại. Những gì chỉ dịch vụ biết (trùng tên,
 * quá số lượng) KHÔNG kiểm ở đây: dịch vụ trả lỗi.
 *
 * Mỗi check có thông điệp riêng — zod mượn thông điệp của schema chủ cho check không có thông điệp.
 * Độ dài đếm theo `String.length` (UTF-16) như dịch vụ, nên KHÔNG dùng `.max` của zod (đếm code point).
 */

/** Tiêu đề tài liệu tối đa (theo action nhập tài liệu); dịch vụ bằng chứng cho phép dài hơn (id nguồn 500). */
export const MAX_DOCUMENT_TITLE = 200;
export const DOCUMENT_TITLE_MESSAGE = `Tiêu đề phải dài 1-${MAX_DOCUMENT_TITLE} ký tự`;
export const DOCUMENT_EMPTY_MESSAGE = "Nội dung không được để trống";
export const DOCUMENT_TOO_LARGE_MESSAGE = `Nội dung vượt trần ${MAX_EVIDENCE_BYTES} byte`;

export const importDocumentFormSchema = z.object({
  title: z.string("Tiêu đề phải là văn bản").check(
    z.overwrite((s) => s.normalize("NFC").trim()),
    z.minLength(1, DOCUMENT_TITLE_MESSAGE),
    z.refine((s) => s.length <= MAX_DOCUMENT_TITLE, DOCUMENT_TITLE_MESSAGE),
  ),
  // Nội dung giữ NGUYÊN VĂN (không trim): dịch vụ chỉ từ chối nội dung rỗng hẳn hoặc quá trần byte.
  content: z.string("Nội dung phải là văn bản").check(
    z.minLength(1, DOCUMENT_EMPTY_MESSAGE),
    z.refine(
      (s) => evidenceBytes(s) <= MAX_EVIDENCE_BYTES,
      DOCUMENT_TOO_LARGE_MESSAGE,
    ),
  ),
});
export const IMPORT_DOCUMENT_FORM_KEYS = ["title", "content"] as const;

/** Tên dự án / bí danh: NFC, cắt khoảng trắng, gộp khoảng trắng liên tiếp — như `cleanName` của dịch vụ. */
const knowledgeName = (what: string) =>
  z.string(`${what} phải là văn bản`).check(
    z.overwrite(normalizeName),
    z.minLength(1, nameLengthMessage(what)),
    z.refine((s) => s.length <= MAX_NAME, nameLengthMessage(what)),
  );

export const projectFormSchema = z.object({ name: knowledgeName("Tên dự án") });
export const PROJECT_FORM_KEYS = ["name"] as const;

export const aliasFormSchema = z.object({ alias: knowledgeName("Bí danh") });
export const ALIAS_FORM_KEYS = ["alias"] as const;
