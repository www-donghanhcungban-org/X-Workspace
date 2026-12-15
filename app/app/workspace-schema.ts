import * as z from "zod/mini";

import { WORKSPACE_NAME_MAX } from "@/src/workspaces/limits";

export { WORKSPACE_NAME_MAX };

/**
 * Schema form tạo workspace — IMPORT Ở CẢ CLIENT (`create-workspace-form.tsx`) VÀ SERVER (`actions.ts`)
 * (FE-FORM-001). Dùng `zod/mini` để gói client nhỏ (ngân sách bundle ở `perf-budget.json` còn ít chỗ).
 *
 * Chuẩn hoá và đếm độ dài giống dịch vụ: NFC, cắt khoảng trắng hai đầu, rồi `length` theo UTF-16 (zod `.max`
 * đếm theo code point nên KHÔNG dùng ở đây — emoji hai đơn vị sẽ qua schema nhưng bị dịch vụ từ chối).
 */
export const workspaceFormSchema = z.object({
  name: z.string("Tên workspace phải là văn bản").check(
    z.overwrite((s) => s.normalize("NFC").trim()),
    z.minLength(1, "Tên workspace không được để trống"),
    z.refine(
      (s) => s.length <= WORKSPACE_NAME_MAX,
      `Tên workspace tối đa ${WORKSPACE_NAME_MAX} ký tự`,
    ),
  ),
});

/** Các trường FormData của form (client và server cùng lấy đúng các khoá này). */
export const WORKSPACE_FORM_KEYS = ["name"] as const;

export type WorkspaceFormFields = z.output<typeof workspaceFormSchema>;
