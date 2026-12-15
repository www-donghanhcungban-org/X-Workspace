"use server";

import { redirect } from "next/navigation";

import {
  formFields,
  parseForm,
  type FieldErrors,
} from "@/app/_components/form-schema";
import { ConflictError } from "@/src/auth/errors";
import { ValidationError } from "@/src/providers/types";
import { getContainer, requireUser } from "@/src/server/runtime";

import { workspaceFormSchema } from "./workspace-schema";

export interface FormState {
  error: string | null;
  fieldErrors?: FieldErrors<"name">;
}

export async function createWorkspaceAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  // FE-FORM-001: cùng schema với client — chặn dữ liệu sai trước khi chạm dịch vụ (dịch vụ vẫn tự kiểm lại).
  const parsed = parseForm(workspaceFormSchema, formFields(formData, ["name"]));
  if (!parsed.ok)
    return {
      error: "Vui lòng sửa các trường bị đánh dấu.",
      fieldErrors: parsed.fieldErrors,
    };
  let id: string;
  try {
    const ws = await getContainer().services.workspaces.create({
      actorId: user.id,
      name: parsed.data.name,
    });
    id = ws.id;
  } catch (e) {
    // Chỉ lỗi nghiệp vụ đã biết mới hiện thông điệp; lỗi khác để biên lỗi của trang xử lý.
    if (e instanceof ValidationError || e instanceof ConflictError)
      return { error: e.message };
    throw e;
  }
  redirect(`/app/${id}`);
}
