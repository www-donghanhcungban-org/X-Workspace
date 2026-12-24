import * as z from "zod/mini";

import { secretField } from "@/app/_components/form-schema";
import { accountFieldMessage, MAX_ACCOUNT_FIELD } from "@/src/accounts/limits";
import {
  isValidWebhookSecret,
  WEBHOOK_SECRET_MESSAGE,
} from "@/src/connections/limits";

/**
 * Schema ba form ở trang Kết nối — IMPORT Ở CẢ CLIENT (`forms.tsx`) VÀ SERVER (`actions.ts`) (FE-FORM-001).
 * Dùng `zod/mini` để gói client nhỏ. Luật và thông điệp khớp dịch vụ (`services.connections`, `services.accounts`;
 * dịch vụ vẫn tự kiểm lại). Những gì chỉ dịch vụ biết (nguồn dữ liệu có tồn tại, nền tảng được hỗ trợ) KHÔNG
 * kiểm ở đây: dịch vụ trả lỗi chung.
 *
 * Mỗi check có thông điệp riêng — zod mượn thông điệp của schema chủ cho check không có thông điệp.
 */

/** Chuỗi bắt buộc, chuẩn hoá NFC + cắt khoảng trắng như dịch vụ trước khi đếm. */
const trimmed = (notString: string, empty: string) =>
  z.string(notString).check(
    z.overwrite((s) => s.normalize("NFC").trim()),
    z.minLength(1, empty),
  );

export const addConnectionFormSchema = z.object({
  provider: z
    .string("Nguồn dữ liệu không hợp lệ")
    .check(z.minLength(1, "Chọn nguồn dữ liệu")),
  label: trimmed("Nhãn phải là văn bản", "Nhãn không được rỗng"),
  // Khoá API giữ nguyên văn (không trim ngầm), chỉ cấm toàn khoảng trắng như dịch vụ.
  credentials: secretField(
    z
      .string("Khoá phải là văn bản")
      .check(z.refine((s) => s.trim() !== "", "Khoá không được rỗng")),
  ),
});
export const ADD_CONNECTION_FORM_KEYS = [
  "provider",
  "label",
  "credentials",
] as const;

export const webhookSecretFormSchema = z.object({
  // Dán nguyên văn: khoảng trắng thừa là lỗi để người dùng biết (khớp dịch vụ), không tự cắt.
  secret: secretField(
    z
      .string("Secret phải là văn bản")
      .check(z.refine(isValidWebhookSecret, WEBHOOK_SECRET_MESSAGE)),
  ),
});
export const WEBHOOK_SECRET_FORM_KEYS = ["secret"] as const;

const accountText = (label: string) =>
  z.string(`${label} phải là văn bản`).check(
    z.overwrite((s) => s.normalize("NFC").trim()),
    z.minLength(1, accountFieldMessage(label)),
    z.refine((s) => s.length <= MAX_ACCOUNT_FIELD, accountFieldMessage(label)),
  );

export const addAccountFormSchema = z.object({
  platform: z
    .string("Nền tảng không hợp lệ")
    .check(z.minLength(1, "Chọn nền tảng")),
  externalId: accountText("Mã tài khoản"),
  displayName: accountText("Tên hiển thị"),
});
export const ADD_ACCOUNT_FORM_KEYS = [
  "platform",
  "externalId",
  "displayName",
] as const;
