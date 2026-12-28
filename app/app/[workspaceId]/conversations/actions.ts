"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";

import {
  invalidActionState,
  type FormActionState,
} from "@/app/_components/action-state";
import {
  formFields,
  parseForm,
  type InvalidForm,
} from "@/app/_components/form-schema";
import type { DraftView } from "@/src/actions/drafts";
import { blockLabel, describeActionError } from "@/src/actions/labels";
import {
  AI_ANSWER_LABEL,
  PROPOSAL_REJECTION_LABEL,
  describeAskError,
} from "@/src/ai/labels";
import { ConflictError } from "@/src/auth/errors";
import { FeatureDisabledError } from "@/src/modules/require-feature";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import {
  DRAFT_FORM_KEYS,
  draftFormSchema,
} from "./[conversationId]/draft-schema";

/** `runs` đổi sau mỗi lần gửi form để thông báo được đọc lại dù nội dung giống lần trước; có thể kèm lỗi theo ô. */
export type FormState = FormActionState;
/** Chỉ trả bản nháp vừa được lưu, không dựng cả trang trong phản hồi ghi. */
export type SavedDraftReceipt = Pick<
  DraftView,
  "id" | "currentVersion" | "text" | "source"
> & { idempotencyKey: string };
export type SaveDraftState = FormState & { saved?: SavedDraftReceipt };
const receiptOf = (draft: DraftView): SavedDraftReceipt => ({
  id: draft.id,
  currentVersion: draft.currentVersion,
  text: draft.text,
  source: draft.source,
  idempotencyKey: randomUUID(),
});

// Không export: tệp "use server" chỉ được export hàm bất đồng bộ.
const INBOX_DISABLED = "Hộp thư chưa được bật cho workspace này.";

const done = (prev: FormState, message: string, error = false): FormState => ({
  message,
  error,
  runs: prev.runs + 1,
});

const field = (f: FormData, name: string) => {
  const v = f.get(name);
  return typeof v === "string" ? v : "";
};

/** Chạy một thao tác; lỗi người dùng gặp được → lời nhắn, lỗi lạ ném lại (không in ra giao diện). */
async function run(
  workspaceId: string,
  conversationId: string,
  prev: FormState,
  fn: (ctx: {
    actorId: string;
    services: ReturnType<typeof getContainer>["services"];
  }) => Promise<
    | string
    | { error: string }
    | { invalid: InvalidForm }
    | { message: string; saved: SavedDraftReceipt }
  >,
): Promise<SaveDraftState> {
  const { user } = await requireWorkspace(workspaceId);
  try {
    const message = await fn({
      actorId: user.id,
      services: getContainer().services,
    });
    // Schema từ chối: lỗi theo ô, dịch vụ chưa được gọi nên không có gì để làm mới.
    if (typeof message === "object" && "invalid" in message)
      return invalidActionState(prev.runs + 1, message.invalid);
    if (typeof message === "object" && "saved" in message)
      return { ...done(prev, message.message), saved: message.saved };
    revalidatePath(`/app/${workspaceId}/conversations/${conversationId}`);
    return typeof message === "string"
      ? done(prev, message)
      : done(prev, message.error, true);
  } catch (e) {
    // Module tắt giữa lúc trang dựng và lúc bấm (người vận hành tắt `core.inbox`): lời nhắn, không phải trang lỗi.
    if (e instanceof FeatureDisabledError)
      return done(prev, INBOX_DISABLED, true);
    return done(prev, describeActionError(e), true);
  }
}

/** Lưu nháp: chưa có thì tạo, đã có thì tạo phiên bản mới (khoá lạc quan theo phiên bản người dùng đang xem). */
export async function saveDraftAction(
  workspaceId: string,
  conversationId: string,
  prev: FormState,
  formData: FormData,
): Promise<SaveDraftState> {
  return run(
    workspaceId,
    conversationId,
    prev,
    async ({ actorId, services }) => {
      const parsed = parseForm(
        draftFormSchema,
        formFields(formData, DRAFT_FORM_KEYS),
      );
      if (!parsed.ok) return { invalid: parsed };
      const { text } = parsed.data;
      const draftId = field(formData, "draftId");
      if (draftId === "") {
        const creationId = field(formData, "creationId");
        const draft = await services.drafts.create({
          ...(creationId && { creationId, retry: prev.error && prev.runs > 0 }),
          actorId,
          workspaceId,
          conversationId,
          text,
        });
        return { message: "Đã lưu nháp.", saved: receiptOf(draft) };
      }
      const draft = await services.drafts.edit({
        actorId,
        workspaceId,
        draftId,
        expectedConversationId: conversationId,
        baseVersion: Number(field(formData, "baseVersion")),
        text,
      });
      return {
        message: "Đã lưu phiên bản mới của nháp.",
        saved: receiptOf(draft),
      };
    },
  );
}

/**
 * Xin AI gợi ý nháp (RM-06). Chỉ TẠO nháp `source: "ai"`; không gửi gì. Lời từ chối của lớp đề xuất (thiếu căn cứ, số liệu lạ,
 * chủ đề nhạy cảm…) là kết quả bình thường → hiện bằng lời, không phải lỗi hệ thống. Lỗi lạ ném lại, không in ra giao diện.
 */
export async function proposeDraftAction(
  workspaceId: string,
  conversationId: string,
  prev: FormState,
) {
  return run(
    workspaceId,
    conversationId,
    prev,
    async ({ actorId, services }) => {
      try {
        const r = await services.aiDrafts.proposeDraft({
          actorId,
          workspaceId,
          conversationId,
        });
        if (!r.proposed) return { error: PROPOSAL_REJECTION_LABEL[r.reason] };
        const missing =
          r.missing.length > 0
            ? ` AI cho biết còn thiếu: ${r.missing.join("; ")}.`
            : "";
        return `Đã tạo nháp (${AI_ANSWER_LABEL}). Hãy đọc, kiểm lại và sửa trước khi yêu cầu gửi.${missing}`;
      } catch (e) {
        if (e instanceof FeatureDisabledError) return { error: INBOX_DISABLED };
        // Đã có nháp mở: trả lời nhắn (không ném) để trang được làm mới và hiện nháp đó.
        if (e instanceof ConflictError)
          return { error: describeActionError(e) };
        // Quyền/không thấy/AI tắt/mô hình lỗi → lời nhắn; lỗi lạ `describeAskError` ném tiếp.
        return { error: describeAskError(e) };
      }
    },
  );
}

export async function discardDraftAction(
  workspaceId: string,
  conversationId: string,
  draftId: string,
  expectedVersion: number,
  prev: FormState,
) {
  return run(
    workspaceId,
    conversationId,
    prev,
    async ({ actorId, services }) => {
      await services.drafts.discard({
        actorId,
        workspaceId,
        draftId,
        expectedVersion,
        expectedConversationId: conversationId,
      });
      return "Đã bỏ nháp.";
    },
  );
}

/** Yêu cầu gửi: khoá lũy đẳng đến từ form (sinh khi dựng trang) nên bấm đúp không tạo hai hành động. */
export async function requestSendAction(
  workspaceId: string,
  conversationId: string,
  draftId: string,
  prev: FormState,
  formData: FormData,
) {
  return run(
    workspaceId,
    conversationId,
    prev,
    async ({ actorId, services }) => {
      const a = await services.actions.requestSend({
        actorId,
        workspaceId,
        draftId,
        // Phiên bản người dùng đang xem (trường ẩn của form); thiếu/sai → NaN → ValidationError, không đoán bản hiện hành.
        expectedDraftVersion: Number(field(formData, "expectedDraftVersion")),
        // Ngữ cảnh người dùng đã thấy (bắt buộc, D-142): thiếu → ValidationError. Trang không dựng được ngữ cảnh thì không
        // có trường này và việc gửi bị từ chối thay vì gửi mà người duyệt chưa thấy gì.
        expectedContextRevision: field(formData, "expectedContextRevision"),
        idempotencyKey: field(formData, "idempotencyKey"),
      });
      if (a.state === "blocked") return { error: blockLabel(a.blockedReason) };
      return "Đã xếp hàng gửi. Trạng thái cập nhật ở mục bên dưới.";
    },
  );
}

export async function cancelActionAction(
  workspaceId: string,
  conversationId: string,
  actionId: string,
  prev: FormState,
) {
  return run(
    workspaceId,
    conversationId,
    prev,
    async ({ actorId, services }) => {
      const a = await services.actions.cancel({
        actorId,
        workspaceId,
        actionId,
      });
      return a.state === "cancel_requested"
        ? "Đã yêu cầu huỷ; nếu tin đã đi thì không rút lại được."
        : "Đã huỷ, tin sẽ không được gửi.";
    },
  );
}

export async function resolveUnknownAction(
  workspaceId: string,
  conversationId: string,
  actionId: string,
  outcome: "sent" | "not_sent",
  prev: FormState,
) {
  return run(
    workspaceId,
    conversationId,
    prev,
    async ({ actorId, services }) => {
      await services.actions.resolveUnknown({
        actorId,
        workspaceId,
        actionId,
        outcome,
      });
      return outcome === "sent"
        ? "Đã ghi: tin đã được gửi."
        : "Đã ghi: tin chưa được gửi.";
    },
  );
}
