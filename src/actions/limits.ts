/**
 * Giới hạn và chuẩn hoá nội dung nháp trả lời — module thuần (không DB, không React) để dịch vụ ở server và schema
 * form ở client cùng import một nguồn, không thể lệch nhau.
 */

/** Độ dài tối đa của nội dung một nháp, đếm theo `String.length` (UTF-16) sau chuẩn hoá. */
export const MAX_DRAFT_CHARS = 4000;

/** NFC và cắt khoảng trắng hai đầu (giữ nguyên xuống dòng và khoảng trắng bên trong). */
export const normalizeDraftText = (raw: string): string =>
  raw.normalize("NFC").trim();

/** Thông điệp khi nội dung nháp trống hoặc quá dài. */
export const DRAFT_TEXT_MESSAGE = `Nội dung phải dài 1-${MAX_DRAFT_CHARS} ký tự`;
