import { createHash } from "node:crypto";

/**
 * Băm nội dung tin để đối soát (so băm, không phải giữ nội dung): NFC + cắt khoảng trắng. Đây là băm NỘI DUNG, không phải
 * băm mật khẩu hay khoá (ADR-0006); tệp này được miễn hẹp khỏi luật cấm băm nhanh (BE-AUTH-001).
 */
export const textHashOf = (text: string) =>
  createHash("sha256").update(text.normalize("NFC").trim()).digest("hex");

/** SHA-256 (hex) của byte gốc của một tệp tải lên (F-009: lũy đẳng nhập CSV). Băm nội dung, không phải băm mật khẩu. */
export const fileSha256Of = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

/**
 * Dấu vân tay nội dung của một dãy bản ghi (RM-05: revision ngữ cảnh phản hồi). Mỗi bản ghi mã hoá JSON một dòng nên ranh giới
 * trường không nhập nhằng. Đây là băm NỘI DUNG để phát hiện đổi, không phải băm mật khẩu hay khoá.
 */
export const rowsFingerprintOf = (rows: readonly (readonly unknown[])[]) => {
  const h = createHash("sha256");
  for (const r of rows) h.update(`${JSON.stringify(r)}\n`);
  return h.digest("hex");
};

/**
 * Dấu vân tay của một yêu cầu gửi (RM-01): nháp + phiên bản người duyệt đã xem + hội thoại + băm nội dung. Cùng khoá lũy đẳng
 * mà khác dấu vân tay là xung đột, không phải phát lại. Các phần được nối bằng `\0` (không xuất hiện trong UUID/băm hex).
 */
export const requestFingerprintOf = (parts: {
  draftId: string;
  version: number;
  conversationId: string;
  textHash: string;
}) =>
  createHash("sha256")
    .update(
      [
        "rm1",
        parts.draftId,
        String(parts.version),
        parts.conversationId,
        parts.textHash,
      ].join("\0"),
    )
    .digest("hex");
