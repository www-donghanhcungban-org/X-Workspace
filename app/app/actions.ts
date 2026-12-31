"use server";

import { redirect } from "next/navigation";

import {
  formFields,
  invalidFormState,
  parseForm,
  type FieldErrors,
} from "@/app/_components/form-schema";
import { requestIdOf } from "@/app/_components/request-id";
import { ConflictError } from "@/src/auth/errors";
import { ValidationError } from "@/src/providers/types";
import { getContainer, requireUser } from "@/src/server/runtime";

import { WORKSPACE_FORM_KEYS, workspaceFormSchema } from "./workspace-schema";

export interface FormState {
  error: string | null;
  fieldErrors?: FieldErrors<"name">;
  /** Lỗi cấp form (không thuộc ô nào), hiện kể cả khi đồng thời có lỗi theo ô. */
  formError?: string;
}

export async function createWorkspaceAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  // FE-FORM-001: cùng schema với client — chặn dữ liệu sai trước khi chạm dịch vụ (dịch vụ vẫn tự kiểm lại).
  const parsed = parseForm(
    workspaceFormSchema,
    formFields(formData, WORKSPACE_FORM_KEYS),
  );
  if (!parsed.ok) return invalidFormState<"name">(parsed);
  let id: string;
  try {
    const ws = await getContainer().services.workspaces.create({
      actorId: user.id,
      name: parsed.data.name,
      ...requestIdOf(formData),
    });
    id = ws.id;
  } catch (e) {
    // Chỉ lỗi nghiệp vụ đã biết mới hiện thông điệp; lỗi khác để biên lỗi của trang xử lý.
    // Tên sai (schema đã chặn nên hiếm khi tới đây) gắn vào ô tên; lỗi khác (vd quá giới hạn 20 workspace)
    // không thuộc ô nào nên là lỗi chung.
    if (e instanceof ValidationError)
      return { error: e.message, fieldErrors: { name: e.message } };
    if (e instanceof ConflictError) return { error: e.message };
    throw e;
  }
  redirect(`/app/${id}`);
}
