"use server";

import type { ProjectView } from "@/src/knowledge/service";
import { revalidatePath } from "next/cache";

import {
  failedActionState as failedDocState,
  invalidActionState as invalidDocState,
  type FormActionState,
} from "@/app/_components/action-state";
import { formFields, parseForm } from "@/app/_components/form-schema";
import { requestIdOf } from "@/app/_components/request-id";
import { defaultLogger } from "@/src/log/process";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import {
  ALIAS_FORM_KEYS,
  IMPORT_DOCUMENT_FORM_KEYS,
  PROJECT_FORM_KEYS,
  aliasFormSchema,
  importDocumentFormSchema,
  projectFormSchema,
} from "./document-schema";

export type DocState = FormActionState & {
  projects?: ProjectView[];
};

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
    const request = requestIdOf(formData);
    const knowledge = getContainer().services.knowledge;
    await knowledge.createProject({
      ...request,
      actorId: user.id,
      workspaceId,
      name: parsed.data.name,
    });
    // Khi có khoá, trả biên nhận riêng để phản hồi đứt giữa chừng không thay cây biểu mẫu.
    const receipt = { message: "Đã tạo dự án.", error: false, runs };
    if (!request.requestId) {
      revalidatePath(`/app/${workspaceId}/documents`);
      return receipt;
    }
    try {
      const projects = await knowledge.list({ actorId: user.id, workspaceId });
      return { ...receipt, projects };
    } catch {
      // Giao dịch đã hoàn tất. Không gửi lại dữ liệu khi lượt đọc bị từ chối.
      defaultLogger().warn("Không tải được danh sách sau khi tạo dự án");
      return {
        ...receipt,
        message: "Đã tạo dự án. Tải lại trang để cập nhật danh sách.",
      };
    }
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
