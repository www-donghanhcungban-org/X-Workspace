"use server";

import { revalidatePath } from "next/cache";

import {
  formFields,
  invalidFormState,
  parseForm,
  type FieldErrors,
  type InvalidForm,
} from "@/app/_components/form-schema";
import { ConflictError } from "@/src/auth/errors";
import { describeActionError } from "@/src/actions/labels";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import {
  ALIAS_FORM_KEYS,
  IMPORT_DOCUMENT_FORM_KEYS,
  PROJECT_FORM_KEYS,
  aliasFormSchema,
  importDocumentFormSchema,
  projectFormSchema,
} from "./document-schema";

export interface DocState {
  message: string | null;
  error: boolean;
  runs: number;
  /** Lỗi theo từng ô (schema dùng chung với client). Chỉ có khi không rỗng. */
  fieldErrors?: FieldErrors;
  /** Lỗi cấp form (không thuộc ô nào), hiện kể cả khi đồng thời có lỗi theo ô. */
  formError?: string;
}

/** Schema từ chối: lỗi theo ô (và lỗi cấp form) trả cho form hiện đúng ô, KHÔNG chạm dịch vụ. */
function invalidDocState(runs: number, p: InvalidForm): DocState {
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
function failedDocState(
  runs: number,
  e: unknown,
  conflictFields: Partial<Record<ConflictError["reason"], string>> = {},
): DocState {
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

/** Nhập một tài liệu văn bản: lũy đẳng theo (tiêu đề, nội dung); cùng tiêu đề khác nội dung là phiên bản mới. */
export async function importDocumentAction(
  workspaceId: string,
  prev: DocState,
  formData: FormData,
): Promise<DocState> {
  const { user } = await requireWorkspace(workspaceId);
  const runs = prev.runs + 1;
  const parsed = parseForm(
    importDocumentFormSchema,
    formFields(formData, IMPORT_DOCUMENT_FORM_KEYS),
  );
  if (!parsed.ok) return invalidDocState(runs, parsed);
  try {
    const r = await getContainer().services.evidence.ingest({
      actorId: user.id,
      workspaceId,
      source: "document",
      externalId: parsed.data.title,
      content: parsed.data.content,
      contentType: "text/plain",
      observedAt: new Date(),
    });
    revalidatePath(`/app/${workspaceId}/documents`);
    return {
      message: r.duplicate
        ? "Tài liệu này đã có (cùng tiêu đề và nội dung), không thêm lần nữa."
        : "Đã nhập tài liệu. Tìm được ở mục Tìm kiếm.",
      error: false,
      runs,
    };
  } catch (e) {
    return failedDocState(runs, e);
  }
}

export async function createProjectAction(
  workspaceId: string,
  prev: DocState,
  formData: FormData,
): Promise<DocState> {
  const { user } = await requireWorkspace(workspaceId);
  const runs = prev.runs + 1;
  const parsed = parseForm(
    projectFormSchema,
    formFields(formData, PROJECT_FORM_KEYS),
  );
  if (!parsed.ok) return invalidDocState(runs, parsed);
  try {
    await getContainer().services.knowledge.createProject({
      actorId: user.id,
      workspaceId,
      name: parsed.data.name,
    });
    revalidatePath(`/app/${workspaceId}/documents`);
    return { message: "Đã tạo dự án.", error: false, runs };
  } catch (e) {
    return failedDocState(runs, e, { name_taken: "name" });
  }
}

export async function addAliasAction(
  workspaceId: string,
  projectId: string,
  prev: DocState,
  formData: FormData,
): Promise<DocState> {
  const { user } = await requireWorkspace(workspaceId);
  const runs = prev.runs + 1;
  const parsed = parseForm(
    aliasFormSchema,
    formFields(formData, ALIAS_FORM_KEYS),
  );
  if (!parsed.ok) return invalidDocState(runs, parsed);
  try {
    await getContainer().services.knowledge.addAlias({
      actorId: user.id,
      workspaceId,
      projectId,
      alias: parsed.data.alias,
    });
    revalidatePath(`/app/${workspaceId}/documents`);
    return { message: "Đã thêm bí danh.", error: false, runs };
  } catch (e) {
    return failedDocState(runs, e, { alias_taken: "alias" });
  }
}

export async function removeAliasAction(
  workspaceId: string,
  aliasId: string,
  prev: DocState,
): Promise<DocState> {
  const { user } = await requireWorkspace(workspaceId);
  const runs = prev.runs + 1;
  try {
    await getContainer().services.knowledge.removeAlias({
      actorId: user.id,
      workspaceId,
      aliasId,
    });
    revalidatePath(`/app/${workspaceId}/documents`);
    return { message: "Đã xoá bí danh.", error: false, runs };
  } catch (e) {
    return failedDocState(runs, e);
  }
}
