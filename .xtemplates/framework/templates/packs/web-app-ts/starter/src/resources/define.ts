// Khai một tài nguyên MỘT lần: từ đây ra bảng dữ liệu, form, kiểm dữ liệu, quyền, câu SQL tạo bảng và nhật ký.
// Tệp này chỉ là dữ liệu và kiểu, dùng được ở cả máy chủ lẫn trình duyệt.

export const ROLES = ["owner", "staff", "viewer"] as const;
export type Role = (typeof ROLES)[number];
export type Action = "read" | "write" | "remove";
export type Tone = "neutral" | "success" | "warning" | "danger";

interface Common {
  label: string;
  /** Cho phép bỏ trống; mặc định là bắt buộc. */
  optional?: boolean;
  /** Lời nhắc ngắn dưới ô nhập. */
  hint?: string;
}

export type Field = Common &
  (
    | { kind: "text"; max: number; format?: "email" | "tel" }
    | { kind: "note"; max: number }
    | { kind: "money" }
    | { kind: "date" }
    | { kind: "choice"; options: Readonly<Record<string, string>>; tones?: Readonly<Record<string, Tone>> }
  );

export interface Resource {
  /** Tên bảng và đường dẫn: chữ thường, số, gạch dưới. */
  name: string;
  label: string;
  singular: string;
  fields: Readonly<Record<string, Field>>;
  /** Trường chữ được tìm kiếm. */
  search: readonly string[];
  access: Readonly<Record<Action, readonly Role[]>>;
}

export const text = (label: string, more: Partial<Omit<Extract<Field, { kind: "text" }>, "kind">> = {}): Field => ({
  kind: "text",
  label,
  max: 200,
  ...more,
});
export const note = (label: string, more: Partial<Omit<Extract<Field, { kind: "note" }>, "kind">> = {}): Field => ({
  kind: "note",
  label,
  max: 2000,
  optional: true,
  ...more,
});
/** Số tiền nguyên, đơn vị đồng, không âm. */
export const money = (label: string, more: Partial<Common> = {}): Field => ({ kind: "money", label, ...more });
export const date = (label: string, more: Partial<Common> = {}): Field => ({ kind: "date", label, ...more });
/** `tones` tô nhãn trạng thái ở bảng; lựa chọn không nêu trong đó là `neutral`. */
export const choice = (
  label: string,
  options: Record<string, string>,
  more: Partial<Omit<Extract<Field, { kind: "choice" }>, "kind" | "options">> = {},
): Field => ({
  kind: "choice",
  label,
  options,
  ...more,
});

const NAME = /^[a-z][a-z0-9_]{0,40}$/;
const RESERVED = new Set(["id", "org_id", "version", "created_at", "updated_at"]);

/** Kiểm ngay lúc nạp: tên đi thẳng vào câu SQL tạo bảng nên phải thuộc tập ký tự an toàn. */
export function defineResource(resource: Resource): Resource {
  const names = Object.keys(resource.fields);
  for (const name of [resource.name, ...names]) {
    if (!NAME.test(name) || RESERVED.has(name)) throw new Error(`tên không hợp lệ: ${name}`);
  }
  for (const [name, field] of Object.entries(resource.fields)) {
    if (field.kind === "choice" && !Object.keys(field.options).every((key) => NAME.test(key))) {
      throw new Error(`${resource.name}.${name}: khoá lựa chọn chỉ gồm chữ thường, số, gạch dưới`);
    }
    const tinted = field.kind === "choice" ? Object.keys(field.tones ?? {}) : [];
    const unknown = tinted.find((key) => field.kind === "choice" && !Object.hasOwn(field.options, key));
    if (unknown) throw new Error(`${resource.name}.${name}: sắc thái cho khoá không có trong lựa chọn: ${unknown}`);
  }
  for (const name of resource.search) {
    if (resource.fields[name]?.kind !== "text")
      throw new Error(`${resource.name}: chỉ tìm được ở trường chữ, không phải ${name}`);
  }
  return resource;
}

export const allows = (resource: Resource, action: Action, role: Role): boolean => resource.access[action].includes(role);
