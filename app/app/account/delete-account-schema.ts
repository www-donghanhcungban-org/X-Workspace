import * as z from "zod/mini";

import { secretField } from "@/app/_components/form-schema";

/** Thông điệp khi chưa nhập mật khẩu. */
export const PASSWORD_REQUIRED_MESSAGE = "Hãy nhập mật khẩu để xác nhận.";
/** Thông điệp khi chưa tích ô xác nhận. */
export const CONFIRM_REQUIRED_MESSAGE = "Hãy tích ô xác nhận để xoá tài khoản.";
/** Giá trị trình duyệt gửi cho ô tích khi được chọn (không có `value` → "on"). */
export const CHECKED = "on";

/**
 * Schema form xoá tài khoản — IMPORT Ở CẢ CLIENT VÀ SERVER (FE-FORM-001). Mật khẩu KHÔNG được cắt, chuẩn hoá hay
 * đổi gì (khoảng trắng là một phần của mật khẩu): chỉ đòi khác rỗng; đúng/sai do dịch vụ kiểm với băm đã lưu.
 */
export const deleteAccountFormSchema = z.object({
  password: secretField(
    z
      .string("Hãy nhập mật khẩu để xác nhận.")
      .check(z.refine((s) => s.length > 0, PASSWORD_REQUIRED_MESSAGE)),
  ),
  confirm: z
    .string(CONFIRM_REQUIRED_MESSAGE)
    .check(z.refine((s) => s === CHECKED, CONFIRM_REQUIRED_MESSAGE)),
});
export const DELETE_ACCOUNT_KEYS = ["password", "confirm"] as const;
