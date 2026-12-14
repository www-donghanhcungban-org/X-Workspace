"use server";

import { revalidatePath } from "next/cache";

import { describeActionError } from "@/src/actions/labels";
import { FeatureDisabledError } from "@/src/modules/require-feature";
import { RETAIL_IMPORT_KINDS, type RetailImportKind } from "@/src/db/schema";
import { CSV_MAX_BYTES, type RowError } from "@/src/retail/csv";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

export interface ImportFormState {
  /** `idle` = chưa gửi; còn lại là kết quả của lần gửi gần nhất. */
  status: "idle" | "imported" | "duplicate" | "rejected" | "error";
  message: string | null;
  errors: RowError[];
  /** Tổng số lỗi (có thể lớn hơn `errors.length` vì danh sách bị cắt ở mức tối đa). */
  errorCount: number;
  /** Đổi sau mỗi lần gửi form để thông báo được đọc lại dù nội dung giống lần trước. */
  runs: number;
}

const fail = (prev: ImportFormState, message: string): ImportFormState => ({
  status: "error",
  message,
  errors: [],
  errorCount: 0,
  runs: prev.runs + 1,
});

/**
 * Nhập CSV doanh số/tồn theo cửa hàng (F-009). Quyền (owner/admin) và module `retail.stores` do dịch vụ kiểm trước khi
 * đọc nội dung; action chỉ kiểm hình dạng form (loại, có tệp, cỡ) rồi chuyển kết quả thành lời nhắn. Một dòng lỗi là cả
 * tệp bị từ chối (D-138) nên người dùng sửa tệp rồi gửi lại.
 */
export async function importRetailCsvAction(
  workspaceId: string,
  prev: ImportFormState,
  formData: FormData,
): Promise<ImportFormState> {
  const { user } = await requireWorkspace(workspaceId);
  const kind = formData.get("kind");
  if (
    typeof kind !== "string" ||
    !(RETAIL_IMPORT_KINDS as readonly string[]).includes(kind)
  )
    return fail(prev, "Chọn loại dữ liệu cần nhập.");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0)
    return fail(prev, "Chọn một tệp CSV có nội dung.");
  // Chặn sớm theo cỡ khai báo; dịch vụ vẫn kiểm lại trên byte thật.
  if (file.size > CSV_MAX_BYTES)
    return fail(prev, "Tệp quá lớn (tối đa 5 MB).");

  try {
    const result = await getContainer().services.retailImport.importCsv({
      actorId: user.id,
      workspaceId,
      kind: kind as RetailImportKind,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
    if (result.status === "rejected") {
      return {
        status: "rejected",
        message:
          result.fileError ??
          "Tệp có dòng không hợp lệ nên chưa nhập gì. Sửa các dòng dưới đây rồi gửi lại.",
        errors: result.errors,
        errorCount: result.errorCount,
        runs: prev.runs + 1,
      };
    }
    revalidatePath(`/app/${workspaceId}/retail/import`);
    return {
      status: result.status,
      message:
        result.status === "duplicate"
          ? `Tệp này đã được nhập trước đó (${result.rowCount} dòng), không nhập lại.`
          : `Đã nhập ${result.rowCount} dòng.`,
      errors: [],
      errorCount: 0,
      runs: prev.runs + 1,
    };
  } catch (e) {
    if (e instanceof FeatureDisabledError)
      return fail(
        prev,
        "Module cửa hàng bán lẻ đang tắt. Bật ở mục Module rồi thử lại.",
      );
    return fail(prev, describeActionError(e));
  }
}
