import { assertNoOpenDraft, type DraftService } from "../actions/drafts";
import { requireAction } from "../auth/access";
import type { Db } from "../auth/members";
import type { ReplyProposal, ReplyProposalService } from "../ai/reply-proposal";
import type { createReplyContextBuilder } from "./reply-context";

/**
 * Nối ngữ cảnh → đề xuất của mô hình → NHÁP (RM-06). Chỉ lớp này được ghi nháp từ kết quả AI; `src/ai` không biết nháp hay
 * sổ hành động (D-029). Nháp tạo ra mang `source: "ai"` và chưa được gửi: người vẫn xem, sửa và yêu cầu gửi qua sổ hành động
 * (kiểm phiên bản nháp, ngữ cảnh, quyền, chính sách). Mô hình không chọn đích: hội thoại do người gọi chỉ định và đã qua kiểm
 * quyền/workspace của bộ dựng ngữ cảnh.
 */
export function createAiDraftService({
  db,
  replyContext,
  proposals,
  drafts,
}: {
  db: Db;
  replyContext: Pick<ReturnType<typeof createReplyContextBuilder>, "build">;
  proposals: Pick<ReplyProposalService, "propose">;
  drafts: Pick<DraftService, "create">;
}) {
  return {
    async proposeDraft(input: {
      actorId: string;
      workspaceId: string;
      conversationId: string;
    }): Promise<
      | (Extract<ReplyProposal, { proposed: true }> & { draftId: string })
      | Extract<ReplyProposal, { proposed: false }>
    > {
      // Quyền soạn trả lời kiểm TRƯỚC khi gọi mô hình: người không được trả lời không làm tốn ngân sách hay đưa dữ liệu ra ngoài.
      await requireAction(db, input.actorId, input.workspaceId, "inbox.reply");
      const context = await replyContext.build({
        actorId: input.actorId,
        workspaceId: input.workspaceId,
        conversationId: input.conversationId,
      });
      // Đã có nháp thì khỏi tốn một lần gọi mô hình; lúc ghi còn kiểm lại vì người có thể lưu nháp trong lúc mô hình soạn.
      await assertNoOpenDraft(
        db,
        input.workspaceId,
        context.target.conversationId,
      );
      const p = await proposals.propose({
        actorId: input.actorId,
        workspaceId: input.workspaceId,
        context,
      });
      if (!p.proposed) return p;
      const draft = await drafts.create({
        actorId: input.actorId,
        workspaceId: input.workspaceId,
        // Đích lấy từ ngữ cảnh server đã khoá, không từ đề xuất của mô hình.
        conversationId: context.target.conversationId,
        text: p.reply,
        source: "ai",
        onlyIfNoneOpen: true,
      });
      return { ...p, draftId: draft.id };
    },
  };
}

export type AiDraftService = ReturnType<typeof createAiDraftService>;
