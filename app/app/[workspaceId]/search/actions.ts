"use server";

import {
  invalidActionState,
  type FormActionState,
} from "@/app/_components/action-state";
import { formFields, parseForm } from "@/app/_components/form-schema";
import type { Citation } from "@/src/ai/answer";
import { UNANSWERED_LABEL, describeAskError } from "@/src/ai/labels";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import { ASK_FORM_KEYS, askFormSchema } from "./ask-schema";

export interface AskState extends FormActionState {
  /** Câu trả lời (khi trả lời được) hoặc lý do không trả lời / lỗi. */
  answer: string | null;
  citations: Citation[];
}

export async function askAction(
  workspaceId: string,
  prev: AskState,
  formData: FormData,
): Promise<AskState> {
  const { user } = await requireWorkspace(workspaceId);
  const runs = prev.runs + 1;
  // Schema dùng chung với client (FE-FORM-001): câu hỏi sai bị từ chối theo ô, không chạm dịch vụ/mô hình.
  const parsed = parseForm(askFormSchema, formFields(formData, ASK_FORM_KEYS));
  if (!parsed.ok)
    return { ...invalidActionState(runs, parsed), answer: null, citations: [] };
  try {
    const r = await getContainer().services.answers.ask({
      actorId: user.id,
      workspaceId,
      question: parsed.data.question,
    });
    return r.answered
      ? {
          answer: r.answer,
          message: null,
          error: false,
          citations: r.citations,
          runs,
        }
      : {
          answer: null,
          message: UNANSWERED_LABEL[r.reason],
          error: false,
          citations: [],
          runs,
        };
  } catch (e) {
    return {
      answer: null,
      message: describeAskError(e),
      error: true,
      citations: [],
      runs,
    };
  }
}
