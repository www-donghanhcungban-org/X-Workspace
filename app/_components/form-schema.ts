import {
  flattenError,
  registry,
  type ZodMiniType,
  type output,
} from "zod/mini";

/**
 * Lõi dùng chung của form có schema (FE-FORM-001): CÙNG một schema Zod được import ở component (kiểm trước khi
 * gửi, `useValidatedForm`) và ở server action (`parseForm`), nên hai phía không thể lệch luật. Server vẫn
 * kiểm lại mọi request vì client có thể bị bỏ qua.
 *
 * Module thuần (không React, không DB) để import được từ cả hai phía. Dùng `zod/mini` (gói client nhỏ): schema
 * của form viết bằng `zod/mini`.
 */

/** Lỗi theo từng trường: một thông điệp mỗi trường (đủ cho `aria-describedby`). */
export type FieldErrors<K extends string = string> = Partial<Record<K, string>>;

/** Thông điệp khi schema từ chối ở cấp form mà schema không tự đặt thông điệp (vd đầu vào không phải object). */
export const GENERIC_FORM_ERROR = "Vui lòng kiểm tra lại các trường đã nhập.";
/** Thông điệp khi schema từ chối một trường mà schema không tự đặt thông điệp (zod/mini không nạp locale: mặc định là tiếng Anh). */
export const GENERIC_FIELD_ERROR = "Giá trị chưa hợp lệ.";
/** Thông điệp tóm tắt khi có lỗi theo trường. */
export const FIELD_ERRORS_SUMMARY = "Vui lòng sửa các trường bị đánh dấu.";

/**
 * Giá trị chuỗi của một trường FormData (trường thiếu hoặc là tệp → chuỗi rỗng). Khoá lặp lấy giá trị ĐẦU.
 *
 * Xuống dòng luôn về LF: khi gửi bằng multipart (server action) trình duyệt đổi LF của `<textarea>` thành CRLF, còn
 * `new FormData(form)` ở client vẫn là LF — không chuẩn hoá thì nội dung nhiều dòng sát trần độ dài qua kiểm client nhưng
 * trượt kiểm server (mỗi dòng thêm một ký tự). Ô nhập một dòng không chứa CR/LF nên không bị đổi.
 */
export function formString(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.replace(/\r\n?/g, "\n") : "";
}

/** Gom FormData thành object chuỗi cho schema; chỉ lấy các khoá được yêu cầu (không lọt trường thừa). */
export function formFields<K extends string>(
  form: FormData,
  keys: readonly K[],
): Record<K, string> {
  const out = {} as Record<K, string>;
  for (const k of keys) out[k] = formString(form, k);
  return out;
}

/**
 * Các schema trường được khai là bí mật (khoá API, mật khẩu, token). Dùng registry của zod vì nó theo được bản sao
 * do `.check()` tạo ra.
 */
const secretFields = registry<{ secret: true }>();

/**
 * Khai một trường của schema form là BÍ MẬT (AUD-A11Y-011): giá trị của nó không bao giờ được giữ lại để điền vào
 * form (`keptFields`), dù ô là `password`, `text`, `textarea` hay có nút "hiện mật khẩu" đổi `type`. Không đổi
 * luật kiểm. Trả về bản sao nên schema gốc dùng chung ở chỗ khác không bị đánh dấu theo.
 */
export function secretField<S extends ZodMiniType>(schema: S): S {
  const marked = schema.check() as S;
  secretFields.add(marked, { secret: true });
  return marked;
}

/** Phần định nghĩa schema cần để đi qua các lớp bọc (optional, pipe, union, intersection) và vào object. */
interface SchemaParts {
  shape?: Record<string, ZodMiniType>;
  innerType?: ZodMiniType;
  in?: ZodMiniType;
  out?: ZodMiniType;
  left?: ZodMiniType;
  right?: ZodMiniType;
  options?: readonly ZodMiniType[];
}

const partsOf = (schema: ZodMiniType): SchemaParts =>
  schema._zod.def as SchemaParts;

/** Các schema nằm ngay trong một lớp bọc; rỗng với schema lá. */
function wrapped(schema: ZodMiniType): ZodMiniType[] {
  const d = partsOf(schema);
  return [
    d.innerType,
    d.in,
    d.out,
    d.left,
    d.right,
    ...(d.options ?? []),
  ].filter((s): s is ZodMiniType => s !== undefined);
}

const isSecret = (schema: ZodMiniType): boolean =>
  secretFields.get(schema) !== undefined || wrapped(schema).some(isSecret);

/**
 * Khoá của các trường khai bằng `secretField` trong schema form, kể cả khi bị bọc bởi các lớp ở `SchemaParts`. Không đi vào
 * `lazy`, `array`, `record` hay object lồng: form ở đây chỉ gửi trường phẳng (`formFields`).
 */
export function secretKeys(schema: ZodMiniType): ReadonlySet<string> {
  const { shape } = partsOf(schema);
  if (shape !== undefined)
    return new Set(Object.keys(shape).filter((k) => isSecret(shape[k]!)));
  return new Set(wrapped(schema).flatMap((s) => [...secretKeys(s)]));
}

/**
 * Các giá trị đã gửi ĐƯỢC PHÉP giữ lại để điền vào form sau lỗi: bỏ mọi trường bí mật của schema. Hàm thuần, là
 * đường DUY NHẤT để giữ giá trị ở cả hai phía — hook client dùng nó; server action nào cần trả giá trị đã gửi về
 * form cũng phải qua đây, không trả thẳng `formFields(...)` (hiện chưa action nào trả, D-149).
 */
export function keptFields(
  schema: ZodMiniType,
  fields: Readonly<Record<string, string>>,
): Record<string, string> {
  const secret = secretKeys(schema);
  return Object.fromEntries(
    Object.entries(fields).filter(([k]) => !secret.has(k)),
  );
}

export interface InvalidForm {
  ok: false;
  /** Lỗi theo từng trường (thông điệp đầu tiên của mỗi trường); có thể rỗng. */
  fieldErrors: FieldErrors<string>;
  /** Lỗi cấp form (vd `refine` trên cả object, không thuộc trường nào); luôn có nếu `fieldErrors` rỗng. */
  formError?: string;
}

export type ParsedForm<S extends ZodMiniType> =
  { ok: true; data: output<S> } | InvalidForm;

/**
 * Kiểm `input` bằng `schema`: dữ liệu đã chuẩn hoá hoặc lỗi. Từ chối thì LUÔN có ít nhất một thông điệp để
 * hiện (theo trường hoặc `formError`), không bao giờ trả kết quả lỗi mà người dùng không thấy gì. Thông điệp
 * schema tự đặt luôn được ưu tiên; chỗ nào schema không đặt thì dùng thông điệp tiếng Việt chung (không để lộ
 * "Invalid input" của zod).
 */
export function parseForm<S extends ZodMiniType>(
  schema: S,
  input: unknown,
): ParsedForm<S> {
  const r = schema.safeParse(input, {
    error: (iss) =>
      iss.path !== undefined && iss.path.length > 0
        ? GENERIC_FIELD_ERROR
        : GENERIC_FORM_ERROR,
  });
  if (r.success) return { ok: true, data: r.data };
  const flat = flattenError(r.error) as {
    formErrors: string[];
    fieldErrors: Record<string, string[] | undefined>;
  };
  const fieldErrors: Record<string, string> = {};
  for (const [k, msgs] of Object.entries(flat.fieldErrors)) {
    const msg = msgs?.[0];
    if (msg !== undefined) fieldErrors[k] = msg;
  }
  const formError =
    flat.formErrors[0] ??
    (Object.keys(fieldErrors).length === 0 ? GENERIC_FORM_ERROR : undefined);
  return { ok: false, fieldErrors, formError };
}

/** Có ít nhất một lỗi theo trường. */
export function hasFieldErrors(fe: FieldErrors | undefined): boolean {
  return fe !== undefined && Object.keys(fe).length > 0;
}

/**
 * Trạng thái form trả về từ server action khi schema từ chối. `fieldErrors` chỉ có khi KHÔNG rỗng (form phân
 * biệt "có lỗi theo ô" với "không"), `formError` mang lỗi cấp form kể cả khi đồng thời có lỗi theo ô.
 */
export function invalidFormState<K extends string>(
  p: InvalidForm,
): {
  error: string;
  fieldErrors?: FieldErrors<K>;
  formError?: string;
} {
  return {
    error: p.formError ?? FIELD_ERRORS_SUMMARY,
    fieldErrors: hasFieldErrors(p.fieldErrors)
      ? (p.fieldErrors as FieldErrors<K>)
      : undefined,
    formError: p.formError,
  };
}

/**
 * Lỗi form để HIỆN cho người dùng, gộp lỗi client (ưu tiên, vì mới hơn) và lỗi server; trong lúc server đang xử
 * lý (`pending`) không hiện lỗi server cũ — nó đã lỗi thời.
 *
 * `server.error` là thông điệp lỗi không thuộc ô nào do dịch vụ/quyền trả (vd quá giới hạn workspace); chỉ hiện
 * khi không có lỗi theo ô (khi có, nó chỉ là tóm tắt).
 */
export function shownFormErrors(args: {
  client?: { fieldErrors: FieldErrors; formError?: string };
  server: {
    error: string | null;
    fieldErrors?: FieldErrors;
    formError?: string;
  };
  pending: boolean;
  /**
   * Các khoá mà form THỰC SỰ có chỗ hiện lỗi. Lỗi rơi vào khoá khác (vd trường ẩn) không có ô nào để hiện nên
   * được gom vào dòng lỗi chung — không để người dùng bị chặn mà không thấy lý do. Bỏ qua = mọi khoá đều hiện được.
   */
  displayKeys?: readonly string[];
}): { fieldErrors: FieldErrors; general: string | null } {
  const { client, server, pending, displayKeys } = args;
  if (client !== undefined)
    return foldHidden(
      client.fieldErrors,
      client.formError ?? null,
      displayKeys,
    );
  if (pending) return { fieldErrors: {}, general: null };
  const fe = hasFieldErrors(server.fieldErrors) ? server.fieldErrors! : {};
  return foldHidden(
    fe,
    server.formError ?? (hasFieldErrors(fe) ? null : (server.error ?? null)),
    displayKeys,
  );
}

function foldHidden(
  fieldErrors: FieldErrors,
  general: string | null,
  displayKeys: readonly string[] | undefined,
): { fieldErrors: FieldErrors; general: string | null } {
  if (displayKeys === undefined) return { fieldErrors, general };
  const shown: FieldErrors = {};
  const hidden: string[] = [];
  for (const [key, message] of Object.entries(fieldErrors)) {
    if (message === undefined) continue;
    if (displayKeys.includes(key)) shown[key] = message;
    else hidden.push(message);
  }
  if (hidden.length === 0) return { fieldErrors: shown, general };
  return {
    fieldErrors: shown,
    // Khử trùng và bỏ chuỗi rỗng: nhiều khoá ẩn cùng thông điệp chỉ hiện một lần.
    general: [...new Set([general, ...hidden])]
      .filter((m): m is string => m !== null && m !== "")
      .join(" "),
  };
}
