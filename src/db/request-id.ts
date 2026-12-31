import { createHash } from "node:crypto";

import { ValidationError } from "../providers/types";

const KEY = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/**
 * FE-FORM-007: ID bản ghi suy ra từ khoá yêu cầu của form, để gửi lại cùng khoá trúng đúng dòng cũ. Máy khách không
 * tự chọn được ID (không tái dùng được ID của workspace đã xoá). `scope` gồm người gửi và phạm vi của thao tác.
 */
export function requestRowId(
  kind: string,
  requestId: string,
  ...scope: string[]
): string {
  if (!KEY.test(requestId))
    throw new ValidationError(
      "Khoá yêu cầu không hợp lệ. Tải lại trang rồi thử.",
    );
  const hex = createHash("sha256")
    .update(JSON.stringify([kind, requestId.toLowerCase(), ...scope]))
    .digest("hex");
  // UUID phiên bản 8 (tự định nghĩa), biến thể RFC 9562.
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
