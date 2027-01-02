"use server";

import { revalidatePath } from "next/cache";

import {
  formFields,
  parseForm,
  type FieldErrors,
} from "@/app/_components/form-schema";
import { describeActionError } from "@/src/actions/labels";
import { FeatureDisabledError } from "@/src/modules/require-feature";
import { CSV_MAX_BYTES, type RowError } from "@/src/retail/csv";
import {
  FILE_EMPTY_MESSAGE,
  FILE_TOO_LARGE_MESSAGE,
  checkCsvFile,
} from "@/src/retail/limits";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import { IMPORT_FORM_KEYS, importFormSchema } from "./import-schema";

export interface ImportFormState {
  /** `idle` = chưa gửi; còn lại là kết quả của lần gửi gần nhất. */
  status: "idle" | "imported" | "duplicate" | "rejected" | "error";
  message: string | null;
  errors: RowError[];
  /** Tổng số lỗi (có thể lớn hơn `errors.length` vì danh sách bị cắt ở mức tối đa). */
  errorCount: number;
  /** Đổi sau mỗi lần gửi form để thông báo được đọc lại dù nội dung giống lần trước. */
  runs: number;
  /** Lỗi theo ô (`kind`, `file`): sai loại/thiếu tệp/tệp quá cỡ, hoặc tệp có dòng không hợp lệ. */
  fieldErrors?: FieldErrors;
  /** Giữ loại hợp lệ sau POST trực tiếp, khi chưa có trạng thái client. */
  keptKind?: "stock" | "sales";
}

/**
 * Nhập CSV doanh số/tồn theo cửa hàng (F-009). Quyền (owner/admin) và module `retail.stores` do dịch vụ kiểm trước khi
 * đọc nội dung; action chỉ kiểm hình dạng form (loại, có tệp, cỡ — cùng luật với form ở client, FE-FORM-001) rồi chuyển
 * kết quả thành lời nhắn. Một dòng lỗi là cả tệp bị từ chối (D-138) nên người dùng sửa tệp rồi gửi lại.
 */
export async function importRetailCsvAction(
  workspaceId: string,
  prev: ImportFormState,
  formData: FormData,
): Promise<ImportFormState> {
  const { user } = await requireWorkspace(workspaceId);
  const parsed = parseForm(
    importFormSchema,
    formFields(formData, IMPORT_FORM_KEYS),
  );
  const kept = parsed.ok ? { keptKind: parsed.data.kind } : {};
  const fail = (
    message: string,
    fieldErrors?: FieldErrors,
  ): ImportFormState => ({
    status: "error",
    ...kept,
    message,
    errors: [],
    errorCount: 0,
    runs: prev.runs + 1,
    ...(fieldErrors !== undefined && { fieldErrors }),
  });

  const file = formData.get("file");
  const fileError = checkCsvFile(file);
  if (!parsed.ok || fileError !== null) {
    const fieldErrors: FieldErrors = {
      ...(!parsed.ok && parsed.fieldErrors),
      ...(fileError !== null && { file: fileError }),
    };
    return fail(
      fieldErrors.kind ?? fieldErrors.file ?? "Kiểm tra lại các ô đã nhập.",
      fieldErrors,
    );
  }
  // Chặn sớm theo cỡ khai báo, TRƯỚC khi đọc byte (hàng rào BE-FILE-001); dịch vụ vẫn kiểm lại trên byte thật.
  if (!(file instanceof File))
    return fail(FILE_EMPTY_MESSAGE, { file: FILE_EMPTY_MESSAGE });
  if (file.size > CSV_MAX_BYTES)
    return fail(FILE_TOO_LARGE_MESSAGE, { file: FILE_TOO_LARGE_MESSAGE });

  try {
    const result = await getContainer().services.retailImport.importCsv({
      actorId: user.id,
      workspaceId,
      kind: parsed.data.kind,
      bytes: async () => new Uint8Array(await file.arrayBuffer()),
    });
    if (result.status === "rejected") {
      const message =
        result.fileError ??
        "Tệp có dòng không hợp lệ nên chưa nhập gì. Sửa các dòng dưới đây rồi gửi lại.";
      return {
        status: "rejected",
        ...kept,
        message,
        errors: result.errors,
        errorCount: result.errorCount,
        runs: prev.runs + 1,
        // Tệp là nguyên nhân: gắn vào ô tệp (kèm bảng lỗi theo dòng bên dưới).
        fieldErrors: { file: message },
      };
    }
    // D-267: trả biên nhận riêng để lỗi tải cây trang không gỡ biểu mẫu.
    if (formData.get("receiptOnly") !== "1")
      revalidatePath(`/app/${workspaceId}/retail/import`);
    const kindLabel =
      parsed.data.kind === "stock" ? "Tồn kho theo ngày" : "Doanh số theo ngày";
    const receipt = `${kindLabel}. Mã lô: ${result.batchId}.`;
    return {
      status: result.status,
      message:
        result.status === "duplicate"
          ? `Tệp này đã được nhập trước đó (${result.rowCount} dòng), không nhập lại. ${receipt}`
          : `Đã nhập ${result.rowCount} dòng. ${receipt}`,
      errors: [],
      errorCount: 0,
      runs: prev.runs + 1,
    };
  } catch (e) {
    if (e instanceof FeatureDisabledError)
      return fail(
        "Module cửa hàng bán lẻ đang tắt. Bật ở mục Module rồi thử lại.",
      );
    return fail(describeActionError(e));
  }
}
