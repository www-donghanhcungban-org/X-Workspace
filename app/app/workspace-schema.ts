import { z } from "zod";

/** Độ dài tối đa của tên workspace — khớp `MAX_NAME` của `src/workspaces/service.ts` (dịch vụ vẫn tự kiểm lại). */
export const WORKSPACE_NAME_MAX = 100;

/**
 * Schema form tạo workspace — IMPORT Ở CẢ CLIENT (`create-workspace-form.tsx`) VÀ SERVER (`actions.ts`)
 * (FE-FORM-001). Chuẩn hoá giống dịch vụ: NFC rồi cắt khoảng trắng hai đầu.
 */
export const workspaceFormSchema = z.object({
  name: z
    .string()
    .transform((s) => s.normalize("NFC").trim())
    .pipe(
      z
        .string()
        .min(1, "Tên workspace không được để trống")
        .max(
          WORKSPACE_NAME_MAX,
          `Tên workspace tối đa ${WORKSPACE_NAME_MAX} ký tự`,
        ),
    ),
});

export type WorkspaceFormFields = z.output<typeof workspaceFormSchema>;
