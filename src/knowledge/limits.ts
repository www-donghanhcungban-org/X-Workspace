/**
 * Giới hạn và chuẩn hoá tên dự án / bí danh — module thuần (không DB, không React) để dịch vụ ở server và schema
 * form ở client cùng import một nguồn, không thể lệch nhau.
 */

/** Độ dài tối đa của tên dự án và bí danh, đếm theo `String.length` (UTF-16) sau chuẩn hoá. */
export const MAX_NAME = 100;

/** NFC, cắt khoảng trắng hai đầu, gộp mọi chuỗi khoảng trắng liên tiếp thành một dấu cách. */
export const normalizeName = (raw: string): string =>
  raw.normalize("NFC").trim().replace(/\s+/g, " ");

/** Thông điệp khi tên/bí danh trống hoặc quá dài; `what` là "Tên dự án" hoặc "Bí danh". */
export const nameLengthMessage = (what: string): string =>
  `${what} phải dài 1-${MAX_NAME} ký tự`;
