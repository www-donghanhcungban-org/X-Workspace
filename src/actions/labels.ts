import { ConflictError, ForbiddenError, NotFoundError } from "../auth/errors";
import type { ActionState } from "../db/schema";
import { ValidationError } from "../providers/types";
import type { DeliveryEvidence } from "./ledger";
import type { BlockReason } from "./policy";

/** Trạng thái hành động gửi, nói cho người dùng (đủ mọi giá trị: có test chống lệch). */
export const STATE_LABEL: Record<ActionState, string> = {
  queued: "Đang chờ gửi",
  dispatching: "Đang gửi",
  confirmed: "Đã gửi",
  send_unknown: "Chưa rõ đã gửi hay chưa",
  blocked: "Bị chặn, chưa gửi",
  failed: "Gửi không được",
  cancel_requested: "Đã yêu cầu huỷ (tin có thể đã đi)",
  cancelled: "Đã huỷ",
};

/** Mức bằng chứng tin đã đi (AC-RM-16): không hiện mạnh hơn thứ hệ thống thật sự có. */
export const EVIDENCE_LABEL: Record<DeliveryEvidence, string> = {
  provider_accepted:
    "Nhà cung cấp đã nhận lệnh gửi; chưa có xác nhận đã giao hay đã đọc.",
  found_in_history: "Đã thấy tin trong lịch sử hội thoại của nền tảng.",
  manual: "Người quản trị đã tự kiểm trên nền tảng và xác nhận đã gửi.",
};

/** Vì sao một yêu cầu gửi bị chặn (mã của chính sách gửi). */
export const BLOCK_LABEL: Record<BlockReason, string> = {
  outbound_disabled: "Gửi tin đang tắt trên toàn hệ thống.",
  policy_disabled: "Chủ workspace chưa bật gửi tin.",
  no_incoming_message: "Hội thoại chưa có tin đến nào để trả lời.",
  window_closed: "Đã quá cửa sổ nhắn tin của nền tảng, không thể gửi nữa.",
  text_too_long: "Nội dung vượt giới hạn độ dài của nền tảng.",
  rate_limited: "Đã đạt hạn mức gửi trong giờ này, thử lại sau.",
};

/** Mã lỗi ghi ở hành động `failed`; mã lạ (từ nhà cung cấp) chỉ hiện lời chung, không lộ chi tiết. */
const ERROR_LABEL: Record<string, string> = {
  draft_changed: "Nội dung nháp đã đổi sau khi yêu cầu gửi.",
  confirmed_not_sent: "Người quản trị xác nhận tin chưa được gửi.",
  target_changed:
    "Hội thoại nhận đã đổi sau khi yêu cầu gửi; tin chưa được gửi. Hãy mở lại hội thoại và yêu cầu gửi lại.",
  permission_revoked:
    "Người yêu cầu không còn quyền trả lời trong workspace; tin chưa được gửi.",
  context_changed:
    "Khách đã nhắn thêm sau khi bạn bấm gửi nên nháp có thể đã cũ; tin chưa được gửi. Hãy đọc tin mới rồi yêu cầu gửi lại.",
  module_disabled:
    "Module hộp thư đã bị tắt sau khi yêu cầu gửi; tin chưa được gửi. Bật lại module rồi yêu cầu gửi lại.",
  provider_declined: "Nhà cung cấp từ chối gửi tin.",
  window_closed: "Đã quá cửa sổ nhắn tin của nền tảng.",
  precheck_failed:
    "Lỗi hệ thống khi kiểm tra trước khi gửi; tin chưa được gửi. Có thể yêu cầu gửi lại.",
};

export const blockLabel = (reason: string | null): string =>
  reason !== null && Object.hasOwn(BLOCK_LABEL, reason)
    ? BLOCK_LABEL[reason as BlockReason]
    : "Yêu cầu gửi không được chấp nhận.";

export const errorLabel = (code: string | null): string =>
  code !== null && Object.hasOwn(ERROR_LABEL, code)
    ? ERROR_LABEL[code]!
    : "Gửi không thành công.";

const CONFLICT_LABEL: Partial<Record<ConflictError["reason"], string>> = {
  name_taken: "Tên đã trùng với một dự án hoặc bí danh khác trong workspace.",
  alias_taken: "Bí danh đã trùng với tên hoặc bí danh trong workspace.",
  alias_limit: "Dự án đã đạt số lượng bí danh tối đa.",
  decision_not_active:
    "Quyết định này đã bị thay thế. Tải lại trang rồi chọn quyết định đang hiệu lực.",
  version_conflict: "Nháp vừa được người khác sửa. Tải lại rồi sửa tiếp.",
  draft_closed: "Nháp này đã đóng (đã gửi hoặc đã bỏ).",
  draft_version_mismatch:
    "Nháp đã được sửa sau khi bạn xem. Hãy xem lại bản mới nhất rồi yêu cầu gửi lại.",
  context_changed:
    "Hội thoại có thay đổi (tin mới hoặc tin bị đổi) sau khi bạn xem. Hãy đọc lại hội thoại rồi yêu cầu gửi lại.",
  draft_send_pending:
    "Nháp đang được gửi hoặc chưa rõ đã gửi hay chưa nên chưa bỏ được. Chờ kết quả hoặc nhờ quản trị xác nhận.",
  action_not_cancellable: "Hành động này không còn huỷ được.",
  action_not_unknown: "Hành động này không ở trạng thái chưa rõ.",
  idempotency_conflict:
    "Khoá yêu cầu đã dùng cho nội dung khác. Tải lại trang.",
};

/**
 * Lời nhắn cho lỗi người dùng gây ra hoặc gặp được. Lỗi KHÁC (hạ tầng, bug) được ném lại để lớp trên ghi log và hiện trang
 * lỗi chung — không bao giờ in nội dung lỗi lạ ra giao diện.
 */
export function describeActionError(e: unknown): string {
  if (e instanceof ForbiddenError)
    return "Bạn không có quyền thực hiện thao tác này.";
  if (e instanceof NotFoundError) return "Không tìm thấy mục này.";
  if (e instanceof ValidationError) return e.message;
  if (e instanceof ConflictError)
    return (
      CONFLICT_LABEL[e.reason] ?? "Thao tác xung đột với trạng thái hiện tại."
    );
  throw e;
}
