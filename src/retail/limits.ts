/**
 * Giới hạn và luật hình dạng của form nhập CSV bán lẻ (F-009) — module thuần (không DB, không React) để server action
 * và form ở client cùng import một nguồn, không thể lệch nhau. Nội dung tệp do `csv.ts`/`csv-import.ts` kiểm ở server.
 */

/** Cỡ tệp tối đa (byte). */
export const CSV_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Các loại dữ liệu nhập được. PHẢI trùng `RETAIL_IMPORT_KINDS` ở `src/db/schema.ts` (module đó kéo drizzle nên không
 * import được ở client); `tests/retail/limits.test.ts` giữ hai danh sách khớp nhau.
 */
export const RETAIL_KIND_VALUES = ["sales", "stock"] as const;

export const KIND_MESSAGE = "Chọn loại dữ liệu cần nhập.";
export const FILE_EMPTY_MESSAGE = "Chọn một tệp CSV có nội dung.";
export const FILE_TOO_LARGE_MESSAGE = "Tệp quá lớn (tối đa 5 MB).";

/**
 * Kiểm hình dạng ô tệp theo cỡ khai báo (có tệp, không rỗng, không quá cỡ): thông điệp lỗi hoặc `null`. Không đọc
 * nội dung và không dùng tên tệp. Server vẫn chặn lại trên byte thật ở dịch vụ.
 */
export function checkCsvFile(file: unknown): string | null {
  // Chỉ nhìn `size` (đối tượng giống tệp), không kiểm kiểu lớp tệp: hàng rào BE-FILE-001 giữ mọi chỗ nhận tệp ở đúng
  // hai tệp của đường tải lên (form + action). Action vẫn tự kiểm kiểu tệp thật trước khi đọc byte.
  const size =
    typeof file === "object" && file !== null && "size" in file
      ? (file as { size: unknown }).size
      : undefined;
  // Cỡ hợp lệ là số nguyên dương: NaN, âm, số lẻ, vô cực không bao giờ là cỡ tệp thật nên coi như không có tệp.
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0)
    return FILE_EMPTY_MESSAGE;
  if (size > CSV_MAX_BYTES) return FILE_TOO_LARGE_MESSAGE;
  return null;
}
