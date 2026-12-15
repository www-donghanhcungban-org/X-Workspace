/**
 * Giới hạn của bằng chứng — module thuần (không DB, không React) để dịch vụ ở server và schema form ở client
 * cùng import một nguồn, không thể lệch nhau.
 */

/** Trần kích thước một bản gốc, tính theo byte UTF-8 của nội dung sau NFC. */
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;

/** Số byte UTF-8 của văn bản sau NFC — đúng cách dịch vụ đo trước khi ghi. */
export const evidenceBytes = (text: string): number =>
  new TextEncoder().encode(text.normalize("NFC")).length;
