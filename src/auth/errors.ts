/** Không đủ quyền (hoặc không phải thành viên: không phân biệt, để khỏi lộ workspace tồn tại hay không). */
export class ForbiddenError extends Error {
  readonly code = "forbidden";
  constructor(message = "Không đủ quyền") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/** Đầu vào sai; người gọi sửa được. */
export class ValidationError extends Error {
  readonly code = "validation";
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export class NotFoundError extends Error {
  readonly code = "not_found";
  constructor(message = "Không tìm thấy") {
    super(message);
    this.name = "NotFoundError";
  }
}

/** Thao tác hợp lệ về quyền nhưng vi phạm bất biến nghiệp vụ. */
export class ConflictError extends Error {
  readonly code = "conflict";
  constructor(
    readonly reason:
      | "last_owner"
      | "owner_has_members"
      | "memberships_changed"
      | "already_member"
      | "duplicate_label"
      | "project_erased"
      | "idempotency_conflict"
      | "workspace_limit"
      | "duplicate_account"
      | "project_limit"
      | "name_taken"
      | "alias_limit"
      | "alias_taken"
      | "decision_not_active"
      | "version_conflict"
      | "draft_closed"
      | "draft_exists"
      | "already_answered"
      | "draft_version_mismatch"
      | "context_changed"
      | "draft_send_pending"
      | "conversation_send_pending"
      | "action_not_cancellable"
      | "action_not_unknown"
      | "unknown_not_sent_unproven"
      | "agent_tasks_active"
      | "too_many_attempts",
    message: string,
  ) {
    super(message);
    this.name = "ConflictError";
  }
}
