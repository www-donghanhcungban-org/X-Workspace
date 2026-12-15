/**
 * Giới hạn dữ liệu dùng chung — module thuần (không drizzle, không React) để lược đồ DB, dịch vụ ở server và
 * schema form ở client cùng import một hằng số, không thể lệch nhau (và client không kéo drizzle vào gói).
 */

/** Trần số ngày lưu tin cấu hình được (~100 năm); muốn giữ mãi thì bật `retain_inbox_forever`. */
export const MAX_RETENTION_DAYS = 36_500;
