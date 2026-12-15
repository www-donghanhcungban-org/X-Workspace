import * as z from "zod/mini";

/** Giá trị của ô đồng ý khi được tích (`<input value="yes">`); mọi giá trị khác (kể cả "on", "true") bị từ chối. */
export const CONSENT_VALUE = "yes";

/** Thông điệp khi chưa xác nhận đồng ý liên kết. */
export const CONSENT_MESSAGE =
  "Hãy kiểm tra danh tính và xác nhận phạm vi giao việc trước khi liên kết.";

/**
 * Schema form xác nhận liên kết Telegram (F-008) — IMPORT Ở CẢ CLIENT VÀ SERVER (FE-FORM-001). Đồng ý là hành động
 * chủ động: đúng `"yes"` mới qua, ô bỏ tích thì FormData không có khoá nên coi là chưa đồng ý.
 */
export const bindingConsentSchema = z.object({
  consent: z
    .string(CONSENT_MESSAGE)
    .check(z.refine((s) => s === CONSENT_VALUE, CONSENT_MESSAGE)),
});
export const CONSENT_KEYS = ["consent"] as const;
