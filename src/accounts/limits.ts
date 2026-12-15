/**
 * Giới hạn của tài khoản mạng xã hội — module thuần (không DB, không React) để dịch vụ ở server và schema form
 * ở client cùng import một hằng số, không thể lệch nhau.
 */

/** Độ dài tối đa của mã tài khoản và tên hiển thị, đếm theo `String.length` sau NFC và cắt khoảng trắng. */
export const MAX_ACCOUNT_FIELD = 200;

/** Thông điệp dùng chung cho dịch vụ và form khi một trường chữ của tài khoản trống hoặc quá dài. */
export const accountFieldMessage = (label: string) =>
  `${label} phải dài 1-${MAX_ACCOUNT_FIELD} ký tự`;
