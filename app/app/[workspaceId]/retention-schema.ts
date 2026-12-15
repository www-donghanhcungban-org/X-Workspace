import * as z from "zod/mini";

import { MAX_RETENTION_DAYS } from "@/src/db/limits";

/** Các trường FormData của form (client và server cùng lấy đúng các khoá này). */
export const RETENTION_FORM_KEYS = ["days", "forever"] as const;

export const RETENTION_DAYS_MESSAGE = `Số ngày lưu phải là số nguyên 1-${MAX_RETENTION_DAYS}`;

/**
 * Số ngày từ chuỗi của ô nhập: bỏ trống → `null` (dùng mặc định); số nguyên 1..MAX → số đó; còn lại `undefined`
 * (không hợp lệ). Khớp luật của `services.workspaces.setRetention` (dịch vụ vẫn tự kiểm lại).
 */
export function parseRetentionDays(raw: string): number | null | undefined {
  const t = raw.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= 1 && n <= MAX_RETENTION_DAYS
    ? n
    : undefined;
}

/**
 * Schema form thời hạn lưu tin — IMPORT Ở CẢ CLIENT (`retention-form.tsx`) VÀ SERVER (`actions.ts`)
 * (FE-FORM-001). `forever` là ô tick: có thì `"on"`, không có thì chuỗi rỗng.
 */
export const retentionFormSchema = z.object({
  days: z
    .string("Số ngày lưu phải là văn bản")
    .check(
      z.refine(
        (s) => parseRetentionDays(s) !== undefined,
        RETENTION_DAYS_MESSAGE,
      ),
    ),
  forever: z
    .string("Giá trị giữ vô thời hạn không hợp lệ")
    .check(
      z.refine(
        (v) => v === "" || v === "on",
        "Giá trị giữ vô thời hạn không hợp lệ",
      ),
    ),
});
