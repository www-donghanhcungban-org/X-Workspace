import { describeActionError } from "@/src/actions/labels";
import { ConflictError } from "@/src/auth/errors";

import {
  invalidFormState,
  type FieldErrors,
  type InvalidForm,
} from "./form-schema";

/** Server Component đã gắn các mã đối tượng trước khi truyền action cho biểu mẫu. */
export type BoundFormAction<State> = (
  previous: State,
  data: FormData,
) => Promise<State>;

/**
 * Trạng thái trả về của server action cho họ form có `runs` (Tài liệu, Dự án): lời nhắn + cờ lỗi + số lần chạy, và
 * lỗi theo từng ô khi có (FE-FORM-001). Module phía server, không React — import từ tệp `"use server"` (tệp đó chỉ được
 * export hàm async nên không chứa kiểu/hàm trợ giúp ở đây).
 */
export interface FormActionState {
  message: string | null;
  error: boolean;
  runs: number;
  /** Lỗi theo từng ô (schema dùng chung với client). Chỉ có khi không rỗng. */
  fieldErrors?: FieldErrors;
  /** Lỗi cấp form (không thuộc ô nào), hiện kể cả khi đồng thời có lỗi theo ô. */
  formError?: string;
}

/** Schema từ chối: lỗi theo ô (và lỗi cấp form) trả cho form hiện đúng ô, KHÔNG chạm dịch vụ. */
export function invalidActionState(
  runs: number,
  p: InvalidForm,
): FormActionState {
  const s = invalidFormState(p);
  return {
    message: s.error,
    error: true,
    runs,
    fieldErrors: s.fieldErrors,
    formError: s.formError,
  };
}

/**
 * Dịch vụ từ chối → lời nhắn. `conflictFields`: lý do xung đột → ô gây ra (trùng tên dự án, trùng bí danh): lỗi gắn
 * vào đúng ô đó thay vì chỉ là dòng lỗi chung. Lý do không có trong bảng chỉ là dòng lỗi chung.
 * `describeActionError` ném lại lỗi lạ để biên lỗi của trang xử lý.
 */
export function failedActionState(
  runs: number,
  e: unknown,
  conflictFields: Partial<Record<ConflictError["reason"], string>> = {},
): FormActionState {
  const message = describeActionError(e);
  const field =
    e instanceof ConflictError ? conflictFields[e.reason] : undefined;
  return {
    message,
    error: true,
    runs,
    ...(field !== undefined && { fieldErrors: { [field]: message } }),
  };
}
