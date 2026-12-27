// Đổi giữa chữ người dùng nhập, giá trị lưu ở cơ sở dữ liệu và chữ hiển thị. Lược đồ kiểm suy ra từ khai báo.
import { z } from "zod";
import type { Field, Resource, Tone } from "./define.ts";

export type Value = string | number | null;
export type Values = Record<string, Value>;

const MONEY = new Intl.NumberFormat("vi-VN");
/** Dấu chấm chỉ được ngăn hàng nghìn; "1250000.00" dán từ bảng tính mà bỏ dấu chấm là thành số gấp 100 lần. */
const MONEY_INPUT = /^(\d+|\d{1,3}(\.\d{3})+)$/;

function rule(field: Field): z.ZodType<Value> {
  const label = field.label;
  const required = z.string().min(1, `Hãy nhập ${label.toLowerCase()}`);
  switch (field.kind) {
    case "text": {
      const base = required.max(field.max, `${label} tối đa ${field.max} ký tự`);
      if (field.format === "email") return base.pipe(z.email("Email chưa đúng, ví dụ ten@congty.vn"));
      if (field.format === "tel") return base.regex(/^\+?[\d ]{8,20}$/, "Số điện thoại gồm 8 đến 20 chữ số");
      return base;
    }
    case "note":
      return required.max(field.max, `${label} tối đa ${field.max} ký tự`);
    case "money":
      return required
        .transform((raw) => raw.replace(/[\s₫đ]/g, ""))
        .pipe(z.string().regex(MONEY_INPUT, `${label} là số đồng, không có phần lẻ, ví dụ 1.250.000`))
        .transform((raw) => raw.replaceAll(".", ""))
        .pipe(z.string().max(15, `${label} quá lớn`))
        .transform(Number);
    case "date":
      return required.pipe(z.iso.date("Ngày chưa hợp lệ"));
    case "choice":
      return z.enum(Object.keys(field.options), `Hãy chọn ${label.toLowerCase()}`);
  }
}

/** Trường bỏ trống được thì ô trống thành `null`; khoá lạ trong form bị bỏ, không tới được câu SQL. */
export function parseValues(
  resource: Resource,
  raw: Record<string, string>,
): { ok: true; values: Values } | { ok: false; errors: Record<string, string> } {
  const values: Values = {};
  const errors: Record<string, string> = {};
  for (const [name, field] of Object.entries(resource.fields)) {
    const input = (raw[name] ?? "").trim();
    if (input === "" && field.optional) {
      values[name] = null;
      continue;
    }
    // PostgreSQL không lưu được ký tự NUL; chặn ở đây để thành lỗi của ô thay vì lỗi hệ thống.
    if (input.includes("\0")) {
      errors[name] = `${field.label} có ký tự không dùng được`;
      continue;
    }
    const result = rule(field).safeParse(input);
    if (result.success) values[name] = result.data;
    else errors[name] = result.error.issues[0]?.message ?? `${field.label} chưa hợp lệ`;
  }
  return Object.keys(errors).length === 0 ? { ok: true, values } : { ok: false, errors };
}

/** Giá trị đọc từ cơ sở dữ liệu: `bigint` về dạng chữ ở PostgreSQL nên đổi sang số, đã chặn 15 chữ số lúc ghi. */
export function fromRow(resource: Resource, row: Record<string, unknown>): Values {
  return Object.fromEntries(
    Object.entries(resource.fields).map(([name, field]) => {
      const value = row[name];
      if (value === null || value === undefined) return [name, null];
      return [name, field.kind === "money" ? Number(value) : String(value)];
    }),
  );
}

/** Chữ hiển thị ở bảng. */
export function show(field: Field, value: Value | undefined): string {
  if (value === null || value === undefined) return "—";
  if (field.kind === "money") return `${MONEY.format(Number(value))} ₫`;
  if (field.kind === "date") return String(value).split("-").reverse().join("/");
  if (field.kind === "choice") return field.options[String(value)] ?? String(value);
  return String(value);
}

/** Sắc thái của nhãn trạng thái; `null` thì ô hiện chữ thường. */
export function toneOf(field: Field, value: Value | undefined): Tone | null {
  if (field.kind !== "choice" || !field.tones || value === null || value === undefined) return null;
  const key = String(value);
  return (Object.hasOwn(field.tones, key) ? field.tones[key] : undefined) ?? "neutral";
}

/** Chữ điền sẵn trong ô nhập khi sửa. */
export const toInput = (field: Field, value: Value | undefined): string =>
  value === null || value === undefined ? "" : field.kind === "money" ? MONEY.format(Number(value)) : String(value);
