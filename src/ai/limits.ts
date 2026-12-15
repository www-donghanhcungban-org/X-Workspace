/**
 * Giới hạn và chuẩn hoá câu hỏi hỏi-đáp AI — module thuần (không DB, không React) để dịch vụ ở server và schema form
 * ở client cùng import một nguồn, không thể lệch nhau.
 */

/** Độ dài tối đa của câu hỏi, đếm theo `String.length` (UTF-16) sau chuẩn hoá. */
export const MAX_QUESTION_CHARS = 1000;

/** NFC và cắt khoảng trắng hai đầu (giữ nguyên xuống dòng và khoảng trắng bên trong). */
export const normalizeQuestion = (raw: string): string =>
  raw.normalize("NFC").trim();

/** Thông điệp khi câu hỏi trống hoặc quá dài. */
export const QUESTION_MESSAGE = `Câu hỏi phải dài 1-${MAX_QUESTION_CHARS} ký tự`;
