"use client";

import { useCallback, useRef } from "react";

/**
 * FE-FORM-007: khoá yêu cầu của một form tạo mới. Gọi `stamp` trong `onSubmit` để ghi khoá vào ô ẩn `requestId`:
 * cùng nội dung thì giữ khoá (gửi lại sau khi mất phản hồi nhận đúng kết quả cũ), đổi nội dung thì khoá mới.
 * Gọi `reset` sau khi thành công. Trang HTTP không an toàn (không có `randomUUID`) hoặc chưa có JS: ô để trống,
 * server tạo như trước.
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
      last.current = { content, id: crypto.randomUUID?.() ?? "" };
    input.value = last.current.id;
  }, []);
  const reset = useCallback(() => {
    last.current = null;
  }, []);
  return { stamp, reset };
}
