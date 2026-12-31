/** Đọc khoá yêu cầu của form tạo mới; ô trống (chưa có JS) thì bỏ qua, sai dạng do dịch vụ từ chối. */
export function requestIdOf(formData: FormData): { requestId?: string } {
  const value = formData.get("requestId");
  return typeof value === "string" && value !== "" ? { requestId: value } : {};
}
