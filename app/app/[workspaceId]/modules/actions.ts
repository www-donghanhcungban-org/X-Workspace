"use server";

import { revalidatePath } from "next/cache";

import { describeActionError } from "@/src/actions/labels";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

export interface ModuleFormState {
  message: string | null;
  error: boolean;
  /** Đổi sau mỗi lần gửi form để thông báo được đọc lại dù nội dung giống lần trước. */
  runs: number;
}

/**
 * Bật/tắt một module cho workspace (F-006, D-139). Quyền `modules.manage` và quy tắc "module nào được tắt" do dịch vụ kiểm;
 * action chỉ chuyển lỗi người dùng gặp được thành lời nhắn, lỗi lạ ném tiếp.
 */
export async function setModuleAction(
  workspaceId: string,
  moduleId: string,
  enabled: boolean,
  prev: ModuleFormState,
): Promise<ModuleFormState> {
  const { user } = await requireWorkspace(workspaceId);
  try {
    await getContainer().services.modules.set({
      workspaceId,
      actorId: user.id,
      id: moduleId,
      enabled,
    });
  } catch (e) {
    return {
      message: describeActionError(e),
      error: true,
      runs: prev.runs + 1,
    };
  }
  // Thanh điều hướng của layout phụ thuộc trạng thái module.
  revalidatePath(`/app/${workspaceId}`, "layout");
  return {
    message: enabled ? "Đã bật module." : "Đã tắt module.",
    error: false,
    runs: prev.runs + 1,
  };
}
