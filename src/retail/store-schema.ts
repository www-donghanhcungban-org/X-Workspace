import * as z from "zod/mini";

export const STORE_CODE = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const STORE_FIELDS = ["code", "name"] as const;
export const storeSchema = z.object({
  code: z
    .string()
    .check(
      z.trim(),
      z.regex(
        STORE_CODE,
        "Dùng 1–64 chữ thường không dấu, số hoặc gạch ngang. Bắt đầu bằng chữ hoặc số.",
      ),
    ),
  name: z
    .string()
    .check(
      z.trim(),
      z.minLength(1, "Nhập tên cửa hàng."),
      z.maxLength(120, "Tên dài tối đa 120 ký tự."),
      z.regex(/^[^\p{Cc}]+$/u, "Tên không được chứa ký tự điều khiển."),
    ),
});
