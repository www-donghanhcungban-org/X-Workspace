import { UUID } from "@/src/auth/access";

/** Đọc khoá yêu cầu của form tạo mới ở server action; vắng hoặc sai dạng thì bỏ qua. */
export function requestIdOf(formData: FormData): { requestId?: string } {
  const value = formData.get("requestId");
  return typeof value === "string" && UUID.test(value)
    ? { requestId: value }
    : {};
}
