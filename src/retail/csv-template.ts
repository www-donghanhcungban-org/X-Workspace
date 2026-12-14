import type { RetailImportKind } from "../db/schema";
import { CSV_COLUMNS } from "./csv";

/** Dòng ví dụ theo từng loại; mã cửa hàng phải đổi thành mã thật của workspace trước khi nhập. */
const EXAMPLE: Record<RetailImportKind, readonly string[]> = {
  sales: ["ch01", "2026-01-15", "SKU-001", "3", "450000"],
  stock: ["ch01", "2026-01-15", "SKU-001", "12"],
};

/** Tệp mẫu (tiêu đề + một dòng ví dụ) cho từng loại; cột lấy đúng từ bộ đọc nên không lệch. */
export function csvTemplate(kind: RetailImportKind): string {
  return `${CSV_COLUMNS[kind].join(",")}\n${EXAMPLE[kind].join(",")}\n`;
}
