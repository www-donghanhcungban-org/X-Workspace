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

/** Mã phản hồi chỉ dùng để nhắc kiểm tra trên nền tảng, không đổi mức bằng chứng. */
export function unknownReceiptLabel(ids: readonly string[]): string | null {
  return ids.some((id) => id.trim() !== "")
    ? "Nhà cung cấp đã trả mã tin nhưng hệ thống chưa xác nhận được kết quả. Hãy kiểm tra trên nền tảng. "
    : null;
}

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
    "Tin chưa được gửi vì không xác minh được đích đã duyệt. Hãy kiểm tra lại tài khoản và người nhận trước khi gửi.",
  permission_revoked:
    "Người yêu cầu không còn quyền trả lời trong workspace; tin chưa được gửi.",
  context_changed:
    "Tin chưa được gửi vì không xác minh được hội thoại còn như lúc bạn duyệt. Hãy xem lại hội thoại và nháp trước khi gửi.",
  module_disabled:
    "Module hộp thư đã bị tắt sau khi yêu cầu gửi; tin chưa được gửi. Bật lại module rồi yêu cầu gửi lại.",
  provider_declined: "Nhà cung cấp từ chối gửi tin.",
  "client.proxy_required":
    "Tin chưa được gửi: hệ thống chỉ cho nối mạng xã hội qua proxy/VPN nhưng chưa cấu hình proxy.",
  "client.proxy_unavailable":
    "Tin chưa được gửi: không đi qua được proxy/VPN. Kiểm tra proxy rồi yêu cầu gửi lại.",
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
  project_limit: "Workspace đã đạt số lượng dự án tối đa.",
  name_taken: "Tên đã trùng với một dự án hoặc bí danh khác trong workspace.",
  alias_taken: "Bí danh đã trùng với tên hoặc bí danh trong workspace.",
  alias_limit: "Dự án đã đạt số lượng bí danh tối đa.",
  decision_not_active:
    "Quyết định này đã bị thay thế. Tải lại trang rồi chọn quyết định đang hiệu lực.",
  version_conflict:
    "Nháp vừa được người khác sửa. Tải lại trang sẽ mất chữ đang soạn: hãy chép lại trước rồi sửa tiếp.",
  draft_closed: "Nháp này đã đóng (đã gửi hoặc đã bỏ).",
  already_answered:
    "Hội thoại vừa được trả lời và khách chưa nhắn thêm nên AI không soạn nháp nữa.",
  draft_exists:
    "Hội thoại đã có nháp đang mở. Hãy chép lại chữ đang soạn trước khi tải lại trang để đối chiếu.",
  draft_version_mismatch:
    "Nháp đã được sửa sau khi bạn xem. Hãy xem lại bản mới nhất rồi yêu cầu gửi lại.",
  context_changed:
    "Hội thoại đã thay đổi. Hãy tải lại trang, kiểm tra người nhận và đọc lại tin nhắn trước khi gửi.",
  draft_send_pending:
    "Nháp đang được gửi hoặc chưa rõ đã gửi hay chưa nên chưa sửa hay bỏ được. Chép lại chữ đang soạn nếu có, rồi tải lại trang: còn chờ gửi thì huỷ gửi được, chưa rõ kết quả thì nhờ quản trị xác nhận.",
  conversation_send_pending:
    "Hội thoại có yêu cầu gửi đang xử lý hoặc chưa rõ kết quả. Hãy kiểm tra trước khi gửi tiếp.",
  action_not_cancellable: "Hành động này không còn huỷ được.",
  action_not_unknown: "Hành động này không ở trạng thái chưa rõ.",
  project_erased:
    "Dự án của yêu cầu này đã bị xoá. Tải lại trang trước khi tạo dự án mới.",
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
