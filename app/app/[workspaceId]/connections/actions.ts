"use server";

import { revalidatePath } from "next/cache";

import {
  formFields,
  invalidFormState,
  parseForm,
  type FieldErrors,
} from "@/app/_components/form-schema";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/src/auth/errors";
import { ValidationError } from "@/src/providers/types";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import {
  ADD_ACCOUNT_FORM_KEYS,
  ADD_CONNECTION_FORM_KEYS,
  WEBHOOK_SECRET_FORM_KEYS,
  addAccountFormSchema,
  addConnectionFormSchema,
  webhookSecretFormSchema,
} from "./connection-schema";

export interface ActionState {
  error: string | null;
  ok?: boolean;
  /** Lỗi theo từng ô (schema dùng chung với client). Chỉ có khi không rỗng. */
  fieldErrors?: FieldErrors;
  /** Lỗi cấp form (không thuộc ô nào), hiện kể cả khi đồng thời có lỗi theo ô. */
  formError?: string;
}

/**
 * Lỗi nghiệp vụ đã biết → thông điệp cho người dùng; lỗi khác để biên lỗi của trang xử lý.
 * `conflictFields`: lý do xung đột → ô gây ra nó (trùng nhãn kết nối → `label`, trùng tài khoản → `externalId`):
 * lỗi trùng gắn vào đúng ô đó (`aria-invalid` + mô tả). Lý do không có trong bảng chỉ là dòng lỗi chung, không
 * bị gắn nhầm vào một ô.
 */
function toState(
  e: unknown,
  conflictFields: Partial<Record<ConflictError["reason"], string>> = {},
): ActionState {
  if (e instanceof ConflictError) {
    const field = conflictFields[e.reason];
    return {
      error: e.message,
      ...(field !== undefined && { fieldErrors: { [field]: e.message } }),
    };
  }
  if (e instanceof ValidationError) return { error: e.message };
  if (e instanceof ForbiddenError)
    return { error: "Bạn không có quyền thực hiện thao tác này." };
  if (e instanceof NotFoundError)
    return { error: "Không tìm thấy mục này (có thể đã bị xoá)." };
  throw e;
}

export async function addConnectionAction(
  workspaceId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const { user } = await requireWorkspace(workspaceId);
  // FE-FORM-001: cùng schema với client — chặn dữ liệu sai trước khi chạm dịch vụ (dịch vụ vẫn tự kiểm lại).
  const parsed = parseForm(
    addConnectionFormSchema,
    formFields(form, ADD_CONNECTION_FORM_KEYS),
  );
  if (!parsed.ok) return invalidFormState(parsed);
  try {
    await getContainer().services.connections.create({
      actorId: user.id,
      workspaceId,
      ...parsed.data,
    });
  } catch (e) {
    return toState(e, { duplicate_label: "label" });
  }
  revalidatePath(`/app/${workspaceId}/connections`);
  return { error: null, ok: true };
}

export async function addAccountAction(
  workspaceId: string,
  connectionId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const { user } = await requireWorkspace(workspaceId);
  const parsed = parseForm(
    addAccountFormSchema,
    formFields(form, ADD_ACCOUNT_FORM_KEYS),
  );
  if (!parsed.ok) return invalidFormState(parsed);
  try {
    await getContainer().services.accounts.add({
      actorId: user.id,
      workspaceId,
      connectionId,
      ...parsed.data,
    });
  } catch (e) {
    return toState(e, { duplicate_account: "externalId" });
  }
  revalidatePath(`/app/${workspaceId}/connections`);
  return { error: null, ok: true };
}

export async function setWebhookSecretAction(
  workspaceId: string,
  connectionId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const { user } = await requireWorkspace(workspaceId);
  const parsed = parseForm(
    webhookSecretFormSchema,
    formFields(form, WEBHOOK_SECRET_FORM_KEYS),
  );
  if (!parsed.ok) return invalidFormState(parsed);
  try {
    await getContainer().services.connections.setWebhookSecret({
      actorId: user.id,
      workspaceId,
      connectionId,
      // Chuỗi người dùng dán nguyên văn (không trim ngầm): schema và dịch vụ từ chối khoảng trắng thừa để họ biết.
      secret: parsed.data.secret,
    });
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/app/${workspaceId}/connections`);
  return { error: null, ok: true };
}

export async function clearWebhookSecretAction(
  workspaceId: string,
  connectionId: string,
): Promise<void> {
  const { user } = await requireWorkspace(workspaceId);
  await getContainer()
    .services.connections.setWebhookSecret({
      actorId: user.id,
      workspaceId,
      connectionId,
      secret: null,
    })
    .catch((e: unknown) => {
      if (!(e instanceof NotFoundError)) throw e;
    });
  revalidatePath(`/app/${workspaceId}/connections`);
}

export async function removeConnectionAction(
  workspaceId: string,
  connectionId: string,
): Promise<void> {
  const { user } = await requireWorkspace(workspaceId);
  await getContainer()
    .services.connections.remove({
      actorId: user.id,
      workspaceId,
      connectionId,
    })
    .catch((e: unknown) => {
      // Đã xoá rồi thì coi như xong (idempotent); lỗi khác ném tiếp.
      if (!(e instanceof NotFoundError)) throw e;
    });
  revalidatePath(`/app/${workspaceId}/connections`);
}

export async function removeAccountAction(
  workspaceId: string,
  accountId: string,
): Promise<void> {
  const { user } = await requireWorkspace(workspaceId);
  await getContainer()
    .services.accounts.remove({ actorId: user.id, workspaceId, accountId })
    .catch((e: unknown) => {
      if (!(e instanceof NotFoundError)) throw e;
    });
  revalidatePath(`/app/${workspaceId}/connections`);
}
