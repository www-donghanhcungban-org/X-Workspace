import type { TaskState } from "./port";

export const TASK_LABELS: Record<TaskState, string> = {
  queued: "Đã nhận, đang chờ",
  submitting: "Đang giao cho Hermes",
  running: "Hermes đang thực hiện",
  waiting_approval: "Hermes đang chờ phê duyệt",
  cancel_requested: "Đã yêu cầu dừng, đang chờ xác nhận",
  completed: "Hermes báo hoàn tất, chưa nghiệm thu",
  failed: "Không hoàn tất",
  cancelled: "Đã dừng công việc",
  admission_unknown: "Chưa xác định Hermes đã nhận việc hay chưa",
  runtime_unknown: "Chưa xác định trạng thái thực thi",
  blocked: "Đang bị chặn",
};

export const isTaskTerminal = (state: TaskState) =>
  ["completed", "failed", "cancelled", "blocked"].includes(state);
