/**
 * Giới hạn của workspace — module thuần (không DB, không React) để dịch vụ ở server và schema form ở client
 * cùng import một hằng số, không thể lệch nhau.
 */

/** Độ dài tối đa của tên workspace, đếm theo `String.length` (đơn vị UTF-16) sau NFC và cắt khoảng trắng. */
export const WORKSPACE_NAME_MAX = 100;
