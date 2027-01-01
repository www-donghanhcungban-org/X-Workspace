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

/** Một đuôi ASCII duy nhất. Chấp nhận cả chữ có dấu tách rời trên macOS. */
const CSV_NAME = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _()-]*\.[cC][sS][vV]$/u;

/** Kiểm tên và cỡ trước khi đọc. Dịch vụ kiểm byte thật và cấu trúc, không tin MIME. */
export function checkCsvFile(file: unknown): string | null {
  if (typeof file !== "object" || file === null || !("size" in file))
    return FILE_EMPTY_MESSAGE;
  const size = file.size;
  // Cỡ hợp lệ là số nguyên dương: NaN, âm, số lẻ, vô cực không bao giờ là cỡ tệp thật nên coi như không có tệp.
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0)
    return FILE_EMPTY_MESSAGE;
  if (size > CSV_MAX_BYTES) return FILE_TOO_LARGE_MESSAGE;
  if (
    !("name" in file) ||
    typeof file.name !== "string" ||
    !CSV_NAME.test(file.name) ||
    file.name.slice(0, -4).endsWith(" ")
  )
    return "Tên tệp cần bắt đầu bằng chữ hoặc số. Chỉ dùng chữ, số, khoảng trắng, gạch ngang, gạch dưới hoặc ngoặc tròn và một đuôi .csv liền tên.";
  return null;
}
