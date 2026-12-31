"use client";

import { useCallback, useRef } from "react";

/** `randomUUID` chỉ có ở trang an toàn; bản tự host chạy HTTP dùng `getRandomValues`, server chỉ cần dạng UUID. */
const newId = () =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  )
    .join("")
    .replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");

/**
 * FE-FORM-007: khoá yêu cầu của một form tạo mới. Gọi `stamp` trong `onSubmit` để ghi khoá vào ô ẩn `requestId`:
 * cùng nội dung thì giữ khoá (gửi lại sau khi mất phản hồi nhận đúng kết quả cũ), đổi nội dung thì khoá mới.
 * Gọi `reset` sau khi thành công. Chưa có JS: ô để trống, server tạo như trước. Khoá sống cùng form, nên form
 * phải còn nguyên khi mất phản hồi (`useKeepFormOnLost`).
 */
export function useRequestId() {
  const last = useRef<{ content: string; id: string } | null>(null);
  const stamp = useCallback((form: HTMLFormElement) => {
    const input = form.elements.namedItem("requestId");
    if (!(input instanceof HTMLInputElement)) return;
    const content = JSON.stringify(
      Array.from(new FormData(form)).filter(([key]) => key !== "requestId"),
    );
    if (last.current?.content !== content)
      last.current = { content, id: newId() };
    input.value = last.current.id;
  }, []);
  const reset = useCallback(() => {
    last.current = null;
  }, []);
  return { stamp, reset };
}
