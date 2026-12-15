/**
 * Giới hạn của kết nối nguồn dữ liệu — module thuần (không DB, không React) để dịch vụ ở server và schema form
 * ở client cùng import một hằng số, không thể lệch nhau.
 */

/** Độ dài secret webhook (đếm theo `String.length`); secret không được có khoảng trắng nào. */
export const MIN_WEBHOOK_SECRET = 16;
export const MAX_WEBHOOK_SECRET = 256;

/** Thông điệp dùng chung cho dịch vụ và form khi secret webhook không hợp lệ. */
export const WEBHOOK_SECRET_MESSAGE = `Secret webhook phải dài ${MIN_WEBHOOK_SECRET}-${MAX_WEBHOOK_SECRET} ký tự, không có khoảng trắng`;

/** Secret hợp lệ theo luật của dịch vụ: độ dài trong khoảng, không có khoảng trắng ở bất cứ đâu. */
export function isValidWebhookSecret(s: string): boolean {
  return (
    s.length >= MIN_WEBHOOK_SECRET &&
    s.length <= MAX_WEBHOOK_SECRET &&
    s === s.trim() &&
    !/\s/.test(s)
  );
}
