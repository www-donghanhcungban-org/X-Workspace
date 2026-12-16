"use server";

import { revalidatePath } from "next/cache";

import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/src/auth/errors";
import { formFields, parseForm } from "@/app/_components/form-schema";
import type { FieldErrors } from "@/app/_components/form-schema";
import { ValidationError } from "@/src/providers/types";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import {
  CONSENT_KEYS,
  CONSENT_MESSAGE,
  bindingConsentSchema,
} from "./consent-schema";

export interface TaskActionState {
  error: string | null;
  /** Lỗi theo ô (form xác nhận liên kết): thông điệp gắn vào ô đồng ý. */
  fieldErrors?: FieldErrors;
  ok?: boolean;
  token?: string;
  expiresAt?: string;
}

function failure(e: unknown): TaskActionState {
  if (e instanceof ConflictError || e instanceof ValidationError)
    return { error: e.message };
  if (e instanceof ForbiddenError)
    return {
      error: "Bạn không có quyền giao việc hoặc kết nối đã bị thu hồi.",
    };
  if (e instanceof NotFoundError)
    return { error: "Không tìm thấy công việc hoặc liên kết này." };
  throw e;
}

export async function startPairingAction(
  workspaceId: string,
  _state: TaskActionState,
): Promise<TaskActionState> {
  void _state;
  const { user } = await requireWorkspace(workspaceId);
  try {
    const pair = await getContainer().services.tasks.startPairing({
      actorId: user.id,
      workspaceId,
    });
    revalidatePath(`/app/${workspaceId}/tasks`);
    return {
      error: null,
      token: pair.token,
      expiresAt: pair.expiresAt.toISOString(),
    };
  } catch (e) {
    return failure(e);
  }
}

export async function confirmBindingAction(
  workspaceId: string,
  bindingId: string,
  _state: TaskActionState,
  form: FormData,
): Promise<TaskActionState> {
  void _state;
  const { user } = await requireWorkspace(workspaceId);
  // Schema dùng chung với client (FE-FORM-001); sai thì KHÔNG chạm dịch vụ và lỗi gắn đúng ô đồng ý.
  const parsed = parseForm(
    bindingConsentSchema,
    formFields(form, CONSENT_KEYS),
  );
  if (!parsed.ok)
    return { error: CONSENT_MESSAGE, fieldErrors: parsed.fieldErrors };
  try {
    await getContainer().services.tasks.confirmBinding({
      actorId: user.id,
      workspaceId,
      bindingId,
    });
    revalidatePath(`/app/${workspaceId}/tasks`);
    return { error: null, ok: true };
  } catch (e) {
    return failure(e);
  }
}

export async function revokeBindingAction(
  workspaceId: string,
  bindingId: string,
  _state: TaskActionState,
): Promise<TaskActionState> {
  void _state;
  const { user } = await requireWorkspace(workspaceId);
  try {
    await getContainer().services.tasks.revokeBinding({
      actorId: user.id,
      workspaceId,
      bindingId,
    });
    revalidatePath(`/app/${workspaceId}/tasks`);
    return { error: null, ok: true };
  } catch (e) {
    return failure(e);
  }
}

export async function cancelTaskAction(
  workspaceId: string,
  taskId: string,
  _state: TaskActionState,
): Promise<TaskActionState> {
  void _state;
  const { user } = await requireWorkspace(workspaceId);
  try {
    await getContainer().services.tasks.cancelTask({
      actorId: user.id,
      workspaceId,
      taskId,
    });
    revalidatePath(`/app/${workspaceId}/tasks`);
    revalidatePath(`/app/${workspaceId}/tasks/${taskId}`);
    return { error: null, ok: true };
  } catch (e) {
    return failure(e);
  }
}
