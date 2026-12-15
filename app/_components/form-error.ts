import { useId } from "react";

/**
 * Gắn lỗi của form vào ô nhập (FE-FORM-002, WCAG 3.3.1): khi có lỗi, ô nhận `aria-invalid="true"` và
 * `aria-describedby` trỏ tới phần tử chứa thông điệp lỗi (`id`).
 *
 * `id` sinh bằng `useId` nên duy nhất theo từng form dù nhiều form cùng loại nằm trên một trang
 * (vd mỗi kết nối một form thêm tài khoản). Phần tử thông điệp luôn hiện diện trong DOM (kể cả rỗng) để
 * vùng `aria-live` được trình đọc màn hình theo dõi sẵn; chỉ `invalid` mới phụ thuộc `hasError`.
 *
 * Dùng cho form có MỘT thông điệp lỗi chung. Form có lỗi theo từng trường (vd `PostForm`) tự gắn theo trường.
 */
export function useFormError(hasError: boolean) {
  const id = useId();
  const invalid = hasError
    ? ({ "aria-invalid": true, "aria-describedby": id } as const)
    : ({} as const);
  return { id, invalid };
}
