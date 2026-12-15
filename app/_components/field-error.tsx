/**
 * Lỗi của MỘT trường gắn vào ô nhập tương ứng (FE-FORM-002, WCAG 3.3.1): ô có lỗi nhận `aria-invalid="true"` và
 * `aria-describedby` trỏ tới `<FieldError>` cùng `id`. Dùng cho form có lỗi theo từng trường; form chỉ có một
 * thông điệp chung dùng `useFormError`.
 */
export function fieldErrorProps(id: string, message: string | undefined) {
  return {
    "aria-invalid": message !== undefined ? true : undefined,
    "aria-describedby": message !== undefined ? `${id}-error` : undefined,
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
