"use client";

import { useRef } from "react";

/**
 * Nút cho hành động KHÔNG THỂ HOÀN TÁC (UX-STATE-008): bấm mở dialog nêu rõ đối tượng + hậu quả trước khi
 * gửi form thật; `<dialog>` native nên Esc đóng không xác nhận (hành vi mặc định, không cần code riêng).
 * Đặt BÊN TRONG `<form>` của hành động thật — nút xác nhận là `type="submit"` nên gửi đúng form cha.
 */
export function ConfirmSubmitButton({
  objectLabel,
  consequence,
  confirmLabel,
  pending,
  triggerClassName,
}: {
  /** Tên đối tượng bị tác động, hiện trong dialog (vd "kết nối Trang A"). */
  objectLabel: string;
  /** Hậu quả, nói rõ không hoàn tác được. */
  consequence: string;
  /** Động từ đúng hành động (vd "Xoá kết nối") — không dùng nhãn mơ hồ ("OK", "Có"). */
  confirmLabel: string;
  pending: boolean;
  triggerClassName?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className={triggerClassName}
        onClick={() => ref.current?.showModal()}
      >
        {confirmLabel}
      </button>
      <dialog
        ref={ref}
        aria-label={`Xác nhận: ${confirmLabel} ${objectLabel}`}
        className="rounded border border-border bg-background p-4 text-foreground"
      >
        <p>
          {confirmLabel} <strong>{objectLabel}</strong>? {consequence}
        </p>
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            className="rounded border border-border px-3 py-1.5"
            onClick={() => ref.current?.close()}
          >
            Huỷ
          </button>
          <button
            type="submit"
            disabled={pending}
            className="rounded bg-danger px-3 py-1.5 font-medium text-danger-foreground disabled:opacity-60"
            onClick={() => ref.current?.close()}
          >
            {pending ? "Đang xử lý…" : confirmLabel}
          </button>
        </div>
      </dialog>
    </>
  );
}
