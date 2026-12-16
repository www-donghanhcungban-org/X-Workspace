import * as z from "zod/mini";

import { KIND_MESSAGE, RETAIL_KIND_VALUES } from "@/src/retail/limits";

/**
 * Schema form nhập CSV bán lẻ — IMPORT Ở CẢ CLIENT (`forms.tsx`) VÀ SERVER (`actions.ts`) (FE-FORM-001). Chỉ phủ ô
 * `kind`: ô tệp không đi qua được `formFields` (tệp → chuỗi rỗng) nên có luật riêng `checkCsvFile` (`src/retail/limits`),
 * cũng dùng ở cả hai phía. `IMPORT_FORM_KEYS` có `file` để `kept`/lỗi theo ô biết ô này; schema bỏ qua khoá thừa.
 */
export const importFormSchema = z.object({
  kind: z.enum(RETAIL_KIND_VALUES, KIND_MESSAGE),
});
export const IMPORT_FORM_KEYS = ["kind", "file"] as const;
