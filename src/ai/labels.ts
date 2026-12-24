import { ForbiddenError, NotFoundError } from "../auth/errors";
import type { EvidenceSource } from "../db/schema";
import { ValidationError } from "../providers/types";
import {
  AiBudgetError,
  AiDisabledError,
  AiNotAllowedError,
  ModelError,
} from "./port";
import type { ProposalRejection } from "./reply-proposal";

/** Lý do không trả lời được (`AnswerResult.reason`); đủ mọi giá trị, có test chống lệch. */
export const UNANSWERED_LABEL = {
  no_evidence: "Không tìm thấy nguồn nào liên quan trong kho bằng chứng.",
  insufficient: "Các nguồn tìm được chưa đủ để trả lời chắc chắn.",
  invalid_output:
    "Mô hình trả về kết quả không hợp lệ nên bị loại, không hiển thị câu trả lời.",
  refused: "Mô hình từ chối trả lời câu hỏi này.",
  blocked_input:
    "Câu hỏi có nội dung không được xử lý tự động (ví dụ yêu cầu đổi luật, lộ lời nhắc hoặc hành vi bị cấm như thao túng, chấm điểm xã hội, giả làm người); hãy diễn đạt lại.",
  human_required:
    "Câu hỏi thuộc nhóm nhạy cảm (y tế, pháp lý, tài chính cá nhân, trẻ em, an toàn cá nhân): cần người xem xét, hệ thống không trả lời tự động.",
} as const;
export type UnansweredReason = keyof typeof UNANSWERED_LABEL;

/** Lý do không có đề xuất nháp (`ReplyProposal.reason`); đủ mọi giá trị, có test chống lệch. */
export const PROPOSAL_REJECTION_LABEL: Record<ProposalRejection, string> = {
  ai_context_not_ready:
    "Hội thoại chưa có tin khách nào đang chờ trả lời nên chưa gợi ý được.",
  blocked_input:
    "Tin của khách có nội dung không được xử lý tự động; hãy tự soạn trả lời.",
  human_required:
    "Nội dung thuộc nhóm nhạy cảm (y tế, pháp lý, tài chính cá nhân, trẻ em, an toàn cá nhân): cần người soạn, hệ thống không gợi ý tự động.",
  insufficient:
    "Hội thoại chưa đủ thông tin để gợi ý một trả lời chắc chắn; hãy tự soạn hoặc hỏi lại khách.",
  invalid_output:
    "Mô hình trả về kết quả không hợp lệ nên bị loại, không có gợi ý.",
  refused: "Mô hình từ chối soạn gợi ý cho hội thoại này.",
  unsupported_commitment:
    "Gợi ý của mô hình có cam kết (giao hàng, hoàn tiền, bảo hành, giảm giá, quà tặng…) mà cửa hàng chưa khẳng định trong phần hội thoại đưa cho AI nên bị loại; hãy tự soạn trả lời.",
  unsupported_fact:
    "Gợi ý của mô hình có con số hoặc dữ kiện không có trong hội thoại nên bị loại; hãy tự soạn trả lời.",
};

/** Thông báo đang dùng AI (UX-AI-001, CMP-AI-003): chữ nhìn thấy, hiện trước khi người dùng hỏi. */
export const AI_DISCLOSURE =
  "Phần hỏi đáp do AI (mô hình ngôn ngữ) trả lời, không phải người. AI có thể sai; hãy kiểm tra các nguồn trích dẫn trước khi dựa vào. AI chỉ đọc kho bằng chứng và không tự gửi hay sửa gì.";
/** Nhãn gắn với mỗi câu trả lời do AI tạo (UX-AI-002). */
export const AI_ANSWER_LABEL = "Do AI tạo";

export const SOURCE_LABEL: Record<EvidenceSource, string> = {
  message: "Tin nhắn",
  document: "Tài liệu",
  github: "GitHub",
};

/**
 * Lời nhắn cho lỗi người dùng gặp được khi hỏi đáp. Lỗi KHÁC được ném lại: không in nội dung lỗi lạ ra giao diện.
 * `ModelError` chỉ mang mã ngắn nên an toàn để phân loại nhưng cũng không in nguyên mã.
 */
export function describeAskError(e: unknown): string {
  if (e instanceof AiDisabledError)
    return "AI chưa được bật trên máy chủ này, nên chưa hỏi đáp được. Tìm kiếm vẫn dùng bình thường.";
  if (e instanceof AiNotAllowedError)
    return "Workspace chưa cho phép gửi dữ liệu tới AI đám mây. Chủ workspace có thể bật ở phần cài đặt.";
  if (e instanceof AiBudgetError)
    return "Đã hết ngân sách gọi AI của workspace trong 24 giờ qua. Thử lại sau.";
  if (e instanceof ModelError)
    return e.code === "model.timeout"
      ? "Mô hình AI phản hồi quá chậm. Thử lại sau."
      : "Không gọi được mô hình AI. Thử lại sau.";
  if (e instanceof ForbiddenError)
    return "Bạn không có quyền thực hiện thao tác này.";
  if (e instanceof NotFoundError) return "Không tìm thấy mục này.";
  if (e instanceof ValidationError) return e.message;
  throw e;
}
