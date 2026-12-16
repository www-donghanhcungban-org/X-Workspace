/**
 * Lỗi của MỘT trường gắn vào ô nhập tương ứng (FE-FORM-002, WCAG 3.3.1): ô có lỗi nhận `aria-invalid="true"` và
 * `aria-describedby` trỏ tới `<FieldError>` cùng `id`. Mọi form có ô nhập đều dùng cách này (lỗi chung không thuộc ô nào đi qua
 * `fallbackDescribedBy`).
 *
 * `fallbackDescribedBy`: id của một dòng lỗi CHUNG không thuộc ô nào (vd quá giới hạn workspace). Khi ô không có
 * lỗi riêng, ô chỉ được MÔ TẢ bởi dòng đó — không `aria-invalid`, vì giá trị ô vẫn hợp lệ.
 */
export function fieldErrorProps(
  id: string,
  message: string | undefined,
  fallbackDescribedBy?: string,
) {
  return {
    "aria-invalid": message !== undefined ? true : undefined,
    "aria-describedby":
      message !== undefined ? `${id}-error` : fallbackDescribedBy,
  } as const;
}

export function FieldError({
  id,
  message,
}: {
  id: string;
  message: string | undefined;
}) {
  if (message === undefined) return null;
  return (
    <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-danger">
      {message}
    </p>
  );
}
