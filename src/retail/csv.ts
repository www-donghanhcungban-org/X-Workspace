import { STORE_CODE } from "./store-schema";
import { z } from "zod";

import type { RetailImportKind } from "../db/schema";
import { CSV_MAX_BYTES } from "./limits";

/** Giới hạn tệp nhập (F-009 §1): nguồn ở `limits.ts` để form ở client dùng chung. */
export { CSV_MAX_BYTES };
export const CSV_MAX_ROWS = 20_000;
/** Chỉ trả tối đa chừng này lỗi dòng; tổng số lỗi vẫn được đếm đủ. */
export const CSV_MAX_REPORTED_ERRORS = 100;

export const CSV_COLUMNS: Record<RetailImportKind, readonly string[]> = {
  sales: ["store_code", "date", "sku", "quantity", "revenue"],
  stock: ["store_code", "date", "sku", "on_hand"],
};

export interface SalesRow {
  /** Số dòng trong tệp (tính cả tiêu đề) để báo lỗi đối chiếu cửa hàng. */
  line: number;
  storeCode: string;
  day: string;
  sku: string;
  quantity: number;
  revenue: bigint;
}
export interface StockRow {
  line: number;
  storeCode: string;
  day: string;
  sku: string;
  onHand: number;
}

export interface RowError {
  /** Số dòng trong tệp, tính cả dòng tiêu đề (dòng 1). */
  line: number;
  column: string | null;
  reason: string;
}

export type CsvParseResult<R> =
  | { ok: true; rows: R[]; header: readonly string[] }
  | {
      ok: false;
      /** Lỗi cả tệp (không có dòng cụ thể); null khi chỉ có lỗi dòng. */
      fileError: string | null;
      errors: RowError[];
      errorCount: number;
    };

type Record_ = { line: number; fields: string[] };

/**
 * Tách CSV theo RFC 4180: ngoặc kép bao ô, `""` là một dấu ngoặc kép, ô có thể chứa dấu phẩy và xuống dòng. Trả `null`
 * kèm số dòng và lý do khi ngoặc sai (không tự đoán ý người nhập).
 */
export function splitCsv(
  text: string,
): { records: Record_[] } | { error: { line: number; reason: string } } {
  const records: Record_[] = [];
  let fields: string[] = [];
  let field = "";
  let inQuotes = false;
  let quoted = false; // ô hiện tại đã mở bằng ngoặc kép
  let line = 1;
  let recordLine = 1;
  let i = 0;
  const endField = () => {
    fields.push(field);
    field = "";
    quoted = false;
  };
  const endRecord = () => {
    endField();
    records.push({ line: recordLine, fields });
    fields = [];
  };
  while (i < text.length) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        const next = text[i];
        if (
          next !== undefined &&
          next !== "," &&
          next !== "\n" &&
          next !== "\r"
        )
          return {
            error: {
              line,
              reason: "có ký tự ngay sau dấu ngoặc kép đóng ô",
            },
          };
        continue;
      }
      if (ch === "\n") line++;
      field += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      if (field !== "" || quoted)
        return {
          error: { line, reason: "dấu ngoặc kép nằm giữa ô không được bao" },
        };
      inQuotes = true;
      quoted = true;
      i++;
      continue;
    }
    if (ch === ",") {
      endField();
      i++;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      i++;
      endRecord();
      line++;
      recordLine = line;
      continue;
    }
    field += ch;
    i++;
  }
  if (inQuotes)
    return { error: { line: recordLine, reason: "ngoặc kép chưa được đóng" } };
  // Bản ghi cuối không có xuống dòng; tệp kết thúc đúng bằng xuống dòng thì không có bản ghi thừa.
  if (field !== "" || fields.length > 0 || quoted) endRecord();
  return { records };
}

const INT = /^-?\d{1,15}$/;
const FORMULA_START = /^[=+\-@\t\r]/;
const CONTROL = /[\u0000-\u001f\u007f]/;

const integerText = z
  .string()
  .trim()
  .regex(INT, "phải là số nguyên (không dấu thập phân hay phân cách nghìn)");

const intIn = (min: number, max: number) =>
  integerText
    .transform((s) => parseInt(s, 10) + 0) // Chuẩn hoá -0 cho số lượng và tồn kho.
    .refine((n) => n >= min && n <= max, `phải từ ${min} đến ${max}`);

const MAX_VND = BigInt("100000000000");
const revenueVnd = integerText
  .transform((s) => BigInt(s))
  .refine(
    (n) => n >= -MAX_VND && n <= MAX_VND,
    `phải từ -${MAX_VND} đến ${MAX_VND}`,
  );

const storeCode = z
  .string()
  .trim()
  .regex(
    STORE_CODE,
    "mã cửa hàng không đúng định dạng (chữ thường, số, gạch ngang; tối đa 64 ký tự)",
  );

const sku = z
  .string()
  .trim()
  .min(1, "sku không được để trống")
  .max(64, "sku tối đa 64 ký tự")
  .refine((s) => !CONTROL.test(s), "sku có ký tự điều khiển")
  .refine(
    (s) => !FORMULA_START.test(s),
    "sku không được bắt đầu bằng = + - @ (tránh bị mở như công thức)",
  );

const MIN_DAY = "2000-01-01";

/** Ngày lịch `YYYY-MM-DD` hợp lệ, trong [2000-01-01, ngày UTC hiện tại + 1]. */
const dayWithin = (maxDay: string) =>
  z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "ngày phải dạng YYYY-MM-DD")
    .refine((s) => {
      const d = new Date(`${s}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
    }, "ngày không tồn tại")
    .refine((s) => s >= MIN_DAY, `ngày không được trước ${MIN_DAY}`)
    .refine(
      (s) => s <= maxDay,
      "ngày ở tương lai (tối đa 1 ngày sau hôm nay theo UTC)",
    );

function schemaFor(kind: RetailImportKind, maxDay: string) {
  const base = { store_code: storeCode, date: dayWithin(maxDay), sku };
  return kind === "sales"
    ? z.object({
        ...base,
        quantity: intIn(-1_000_000, 1_000_000),
        revenue: revenueVnd,
      })
    : z.object({ ...base, on_hand: intIn(0, 10_000_000) });
}

/**
 * Phân tích và kiểm tệp CSV doanh số/tồn. Thuần (không DB, không đồng hồ ngầm): `now` do người gọi đưa vào. Một lỗi
 * bất kỳ → cả tệp bị từ chối (D-138); không trả dòng hợp lệ một phần.
 */
export function parseRetailCsv(
  kind: "sales",
  bytes: Uint8Array,
  now: Date,
): CsvParseResult<SalesRow>;
export function parseRetailCsv(
  kind: "stock",
  bytes: Uint8Array,
  now: Date,
): CsvParseResult<StockRow>;
export function parseRetailCsv(
  kind: RetailImportKind,
  bytes: Uint8Array,
  now: Date,
): CsvParseResult<SalesRow | StockRow>;
export function parseRetailCsv(
  kind: RetailImportKind,
  bytes: Uint8Array,
  now: Date,
): CsvParseResult<SalesRow | StockRow> {
  const reject = (fileError: string): CsvParseResult<never> => ({
    ok: false,
    fileError,
    errors: [],
    errorCount: 0,
  });
  if (bytes.byteLength === 0) return reject("Tệp rỗng.");
  if (bytes.byteLength > CSV_MAX_BYTES)
    return reject("Tệp quá lớn (tối đa 5 MB).");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(
      bytes,
    );
  } catch {
    return reject("Tệp không phải UTF-8 hợp lệ.");
  }
  if (text.startsWith("\uFEFF")) text = text.slice(1);

  const split = splitCsv(text);
  if ("error" in split)
    return reject(`Dòng ${split.error.line}: ${split.error.reason}.`);
  const records = split.records;
  // Bỏ các dòng trống ở cuối tệp (xuống dòng thừa); dòng trống giữa tệp là lỗi dòng bên dưới.
  while (records.length > 0) {
    const last = records[records.length - 1]!;
    if (last.fields.length === 1 && last.fields[0] === "") records.pop();
    else break;
  }
  const header = records.shift();
  if (!header) return reject("Tệp không có tiêu đề.");
  if (records.length === 0)
    return reject("Tệp chỉ có tiêu đề, không có dòng dữ liệu.");
  if (records.length > CSV_MAX_ROWS)
    return reject(`Tệp có quá ${CSV_MAX_ROWS} dòng dữ liệu.`);

  const columns = header.fields.map((c) => c.trim());
  const expected = CSV_COLUMNS[kind];
  const missing = expected.filter((c) => !columns.includes(c));
  const unknown = columns.filter((c) => !expected.includes(c));
  const dup = columns.filter((c, i) => columns.indexOf(c) !== i);
  if (missing.length > 0 || unknown.length > 0 || dup.length > 0)
    return reject(
      `Tiêu đề không khớp loại "${kind}" (cần đúng các cột: ${expected.join(", ")}).` +
        (missing.length > 0 ? ` Thiếu: ${missing.join(", ")}.` : "") +
        (unknown.length > 0 ? ` Thừa: ${unknown.join(", ")}.` : "") +
        (dup.length > 0 ? ` Trùng: ${[...new Set(dup)].join(", ")}.` : ""),
    );

  const maxDay = new Date(now.getTime() + 24 * 3_600_000)
    .toISOString()
    .slice(0, 10);
  const schema = schemaFor(kind, maxDay);
  const errors: RowError[] = [];
  let errorCount = 0;
  const addError = (e: RowError) => {
    errorCount++;
    if (errors.length < CSV_MAX_REPORTED_ERRORS) errors.push(e);
  };
  const rows: (SalesRow | StockRow)[] = [];
  const seen = new Map<string, number>();

  for (const rec of records) {
    if (rec.fields.length !== columns.length) {
      addError({
        line: rec.line,
        column: null,
        reason:
          rec.fields.length === 1 && rec.fields[0] === ""
            ? "dòng trống"
            : `có ${rec.fields.length} cột, tiêu đề có ${columns.length}`,
      });
      continue;
    }
    const obj: Record<string, string> = {};
    columns.forEach((c, i) => {
      obj[c] = rec.fields[i]!;
    });
    const parsed = schema.safeParse(obj);
    if (!parsed.success) {
      // Mỗi cột chỉ báo lý do đầu tiên (Zod chạy hết các kiểm của cột, lý do sau thường chỉ là hệ quả).
      const reported = new Set<string | number | symbol>();
      for (const issue of parsed.error.issues) {
        const col = issue.path[0] ?? "";
        if (reported.has(col)) continue;
        reported.add(col);
        addError({
          line: rec.line,
          column: typeof issue.path[0] === "string" ? issue.path[0] : null,
          reason: issue.message,
        });
      }
      continue;
    }
    const v = parsed.data as Record<string, string | number | bigint>;
    const key = `${v.store_code}|${v.date}|${v.sku}`;
    const first = seen.get(key);
    if (first !== undefined) {
      addError({
        line: rec.line,
        column: null,
        reason: `trùng khoá (cửa hàng, ngày, sku) với dòng ${first}`,
      });
      continue;
    }
    seen.set(key, rec.line);
    rows.push(
      kind === "sales"
        ? {
            line: rec.line,
            storeCode: v.store_code as string,
            day: v.date as string,
            sku: v.sku as string,
            quantity: v.quantity as number,
            revenue: v.revenue as bigint,
          }
        : {
            line: rec.line,
            storeCode: v.store_code as string,
            day: v.date as string,
            sku: v.sku as string,
            onHand: v.on_hand as number,
          },
    );
  }
  if (errorCount > 0) return { ok: false, fileError: null, errors, errorCount };
  return { ok: true, rows, header: columns };
}
