"use server";

import { revalidatePath } from "next/cache";

import { formString } from "@/app/_components/form-schema";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/src/auth/errors";
import { ValidationError } from "@/src/providers/types";
import { parseIsoWithOffset } from "@/src/providers/actions";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import {
  fieldErrorsOf,
  postFormSchema,
  type PostFormFieldErrors,
} from "./schema";

export interface PostFormState {
  error: string | null;
  fieldErrors?: PostFormFieldErrors;
  /** Tăng sau mỗi lần đăng thành công: form dùng để đổi khoá idempotency và xoá nội dung. */
  created: number;
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function createPostAction(
  workspaceId: string,
  prev: PostFormState,
  form: FormData,
): Promise<PostFormState> {
  const { user } = await requireWorkspace(workspaceId);
  // FE-FORM-001: cùng schema với client (import ở `post-form.tsx`) — chặn dữ liệu sai TRƯỚC khi chạm dịch vụ,
  // trả lỗi theo từng trường cho `aria-describedby`. Dịch vụ vẫn tự kiểm lại (phòng khi gọi tắt FormData).
  const scheduledAtRaw = str(form, "scheduledAt").trim();
  const parsed = postFormSchema.safeParse({
    accountId: str(form, "accountId"),
    text: formString(form, "text"),
    scheduledAt: scheduledAtRaw === "" ? undefined : scheduledAtRaw,
  });
  if (!parsed.success)
    return {
      ...prev,
      error: "Vui lòng sửa các trường bị đánh dấu.",
      fieldErrors: fieldErrorsOf(parsed.error),
    };
  // Chỉ server quyết thời điểm tương lai: đồng hồ trình duyệt có thể lệch (D-156).
  if (
    parsed.data.scheduledAt &&
    parseIsoWithOffset(parsed.data.scheduledAt)! <= Date.now()
  )
    return {
      ...prev,
      error: "Vui lòng sửa các trường bị đánh dấu.",
      fieldErrors: { scheduledAt: "Giờ hẹn phải ở tương lai" },
    };
  try {
    await getContainer().services.posts.schedule({
      actorId: user.id,
      workspaceId,
      accountId: parsed.data.accountId,
      text: parsed.data.text,
      scheduledAt: parsed.data.scheduledAt,
      idempotencyKey: str(form, "idempotencyKey"),
    });
  } catch (e) {
    if (e instanceof ValidationError || e instanceof ConflictError)
      return { ...prev, error: e.message, fieldErrors: undefined };
    // AUD-CODE-008: giữ fieldErrors cũ (của lần submit trước) ở đây che mất lỗi thật này trên UI
    // (post-form.tsx ẩn `error` khi có `fieldErrors`) — phải xoá để lỗi mới luôn hiện đúng.
    if (e instanceof ForbiddenError)
      return {
        ...prev,
        error: "Bạn không có quyền đăng bài.",
        fieldErrors: undefined,
      };
    if (e instanceof NotFoundError)
      return {
        ...prev,
        error: "Không tìm thấy tài khoản đã chọn.",
        fieldErrors: undefined,
      };
    throw e;
  }
  revalidatePath(`/app/${workspaceId}/posts`);
  return { error: null, fieldErrors: undefined, created: prev.created + 1 };
}
