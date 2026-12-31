"use client";

import { useCallback, useRef, type SyntheticEvent } from "react";

/** `randomUUID` chỉ có ở trang an toàn; bản tự host chạy HTTP dùng `getRandomValues`, server chỉ cần dạng UUID. */
const newId = () =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  )
    .join("")
    .replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");

/**
 * FE-FORM-007: khoá yêu cầu của một form tạo mới, ghi vào ô ẩn `requestId`.
 * - `touch` gắn vào `onInput` và `onChange` của form; `stamp` gọi trong `onSubmit` SAU bước kiểm ở client.
 * - Khoá chỉ đổi khi người dùng sửa ô và nội dung khác lần gửi trước. Trang tự làm mới (thêm/bớt ô chọn) không đổi
 *   khoá, nên gửi lại sau khi mất phản hồi nhận kết quả cũ hoặc báo xung đột, không tạo bản thứ hai.
 * - Gọi `reset` sau khi thành công. Chưa có JS: ô để trống, server tạo như trước. Khoá sống cùng form, nên form
 *   phải còn nguyên khi mất phản hồi (`useKeepFormOnLost`).
 */
export function useRequestId() {
  const last = useRef<{ content: FormData; id: string } | null>(null);
  const edited = useRef(new Set<string>());
  const touch = useCallback(({ target }: SyntheticEvent<HTMLFormElement>) => {
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    ) {
      if (target.name && target.name !== "requestId")
        edited.current.add(target.name);
    }
  }, []);
  const stamp = useCallback((form: HTMLFormElement) => {
    const input = form.elements.namedItem("requestId");
    if (!(input instanceof HTMLInputElement)) return;
    const content = new FormData(form);
    const previous = last.current;
    // Hai form có một giá trị mỗi tên. Ô chọn do trang thêm hoặc gỡ
    // không phải thao tác sửa. So với lần cấp khoá, kể cả sau nhiều lần gửi lại.
    if (
      !previous ||
      Array.from(edited.current).some(
        (name) =>
          content.has(name) &&
          content.get(name) !== (previous.content.get(name) ?? ""),
      )
    )
      last.current = { content, id: newId() };
    edited.current.clear();
    input.value = last.current!.id;
  }, []);
  const reset = useCallback(() => {
    last.current = null;
    edited.current.clear();
  }, []);
  return { stamp, touch, reset };
}
