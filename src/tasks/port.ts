/**
 * Giao việc khác với ModelPort hỏi đáp. Một task nền chỉ có một admission/run;
 * timeout không cấp quyền tạo một lần chạy mới.
 */
export const TASK_STATES = [
  "queued",
  "submitting",
  "running",
  "waiting_approval",
  "cancel_requested",
  "completed",
  "failed",
  "cancelled",
  "admission_unknown",
  "runtime_unknown",
  "blocked",
] as const;
export type TaskState = (typeof TASK_STATES)[number];

export interface RuntimeSnapshot {
  runId: string;
  state:
    | "running"
    | "waiting_approval"
    | "stopping"
    | "completed"
    | "failed"
    | "cancelled"
    | "unknown";
  /** Chỉ là kết quả runtime báo; không chứng nhận kiểm thử hoặc tác động bên ngoài. */
  output?: string;
  errorCode?: string;
}

export interface AgentRuntimePort {
  /** Fingerprint cấu hình/credential; đổi scope không được tiếp tục run bằng credential khác. */
  readonly scope: string;
  capabilities(): Promise<void>;
  submit(input: {
    taskId: string;
    prompt: string;
    idempotencyKey: string;
  }): Promise<{ runId: string }>;
  get(runId: string): Promise<RuntimeSnapshot>;
  stop(runId: string): Promise<void>;
}

/** Lỗi chỉ chứa mã an toàn; không giữ URL có token, body hay exception transport. */
export class AgentTransportError extends Error {
  constructor(
    readonly code: string,
    readonly outcome: "rejected" | "unknown" = "unknown",
  ) {
    super(code);
    this.name = "AgentTransportError";
  }
}

export type TaskCommand =
  | { kind: "pair"; token: string }
  | { kind: "task"; text: string }
  | { kind: "status"; taskId: string }
  | { kind: "cancel"; taskId: string }
  | { kind: "help" };

/** ID là chuỗi ổn định từ transport đã xác thực, không phải tên hiển thị. */
export interface CommandEnvelope {
  connectorId: string;
  updateId: string;
  messageId: string;
  senderId: string;
  chatId: string;
  command: TaskCommand;
  payloadHash: string;
}

export interface CommandDeliveryPort {
  send(input: { chatId: string; text: string }): Promise<{ messageId: string }>;
}

export const TASK_PROMPT_MAX = 8_000;
export const TASK_OUTPUT_MAX = 24_000;
export const TELEGRAM_NOTICE_MAX = 3_500;
