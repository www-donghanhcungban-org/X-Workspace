"use server";

import { revalidatePath } from "next/cache";

import {
  failedActionState,
  invalidActionState,
  type FormActionState,
} from "@/app/_components/action-state";
import { formFields, parseForm } from "@/app/_components/form-schema";
import { requestIdOf } from "@/app/_components/request-id";
import {
  ALIAS_FORM_KEYS,
  aliasFormSchema,
} from "@/app/app/[workspaceId]/documents/document-schema";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import { decisionEntry, type SavedDecision } from "./decision-entry";
import { DECISION_FORM_KEYS, decisionFormSchema } from "./decision-schema";

export type ProjectState = FormActionState & { saved?: SavedDecision };

const refresh = (workspaceId: string, projectId: string) =>
  revalidatePath(`/app/${workspaceId}/projects/${projectId}`);

export async function addAliasAction(
  workspaceId: string,
  projectId: string,
  prev: ProjectState,
  formData: FormData,
): Promise<ProjectState> {
  const { user } = await requireWorkspace(workspaceId);
  const runs = prev.runs + 1;
  const parsed = parseForm(
    aliasFormSchema,
    formFields(formData, ALIAS_FORM_KEYS),
  );
  if (!parsed.ok) return invalidActionState(runs, parsed);
  try {
    await getContainer().services.knowledge.addAlias({
      actorId: user.id,
      workspaceId,
      projectId,
      alias: parsed.data.alias,
    });
    refresh(workspaceId, projectId);
    return { message: "Đã thêm bí danh.", error: false, runs };
  } catch (e) {
    return failedActionState(runs, e, { alias_taken: "alias" });
  }
}

export async function removeAliasAction(
  workspaceId: string,
  projectId: string,
  aliasId: string,
  prev: ProjectState,
): Promise<ProjectState> {
  const { user } = await requireWorkspace(workspaceId);
  const runs = prev.runs + 1;
  try {
    await getContainer().services.knowledge.removeAlias({
      actorId: user.id,
      workspaceId,
      aliasId,
    });
    refresh(workspaceId, projectId);
    return { message: "Đã bỏ bí danh.", error: false, runs };
  } catch (e) {
    return failedActionState(runs, e);
  }
}

/** Ghi quyết định: bắt buộc chọn bằng chứng nguồn; có thể thay một quyết định đang hiệu lực. */
export async function recordDecisionAction(
  workspaceId: string,
  projectId: string,
  prev: ProjectState,
  formData: FormData,
): Promise<ProjectState> {
  const { user } = await requireWorkspace(workspaceId);
  const runs = prev.runs + 1;
  const parsed = parseForm(
    decisionFormSchema,
    formFields(formData, DECISION_FORM_KEYS),
  );
  if (!parsed.ok) return invalidActionState(runs, parsed);
  try {
    const { text, source, supersedes } = parsed.data;
    const request = requestIdOf(formData);
    const decision = await getContainer().services.knowledge.recordDecision({
      actorId: user.id,
      workspaceId,
      projectId,
      text,
      sourceEvidenceItemId: source,
      ...(supersedes !== "" ? { supersedesId: supersedes } : {}),
      ...request,
    });
    // AUD-CODE-107: gửi kèm cây trang bị cắt sẽ gỡ cả form và khoá.
    // Có khoá thì trả biên nhận để cập nhật tại chỗ. POST thường vẫn cần trang mới.
    if (!request.requestId) refresh(workspaceId, projectId);
    return {
      message: "Đã ghi quyết định.",
      error: false,
      runs,
      ...(request.requestId && {
        saved: {
          entry: decisionEntry(decision),
          replaces: supersedes.toLowerCase(),
        },
      }),
    };
  } catch (e) {
    return failedActionState(runs, e, { decision_not_active: "supersedes" });
  }
}
