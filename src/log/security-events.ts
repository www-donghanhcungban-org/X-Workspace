import { escapeString, type Logger } from "./logger";

/**
 * Sự kiện bảo mật có trường chuẩn (SEC-LOG-001/002, OWASP Logging CS). Mỗi sự kiện là MỘT dòng log có cấu trúc:
 * `timestamp` UTC ISO-8601 do logger đặt, rồi `event`, `actor`, `target_type`/`target_id`, `outcome`, `source_ip`,
 * `user_agent`, `request_id`. Không ghi nội dung người dùng, mật khẩu, token, email thô (dùng `actor` là id hoặc băm).
 * Hành động quản trị/đổi cấu hình/xuất xoá dữ liệu nằm ở audit trail trong CSDL (`src/audit`), không trùng ở đây.
 * Danh sách ↔ `docs/security/security-events.md` có test đối chiếu.
 */
export const SECURITY_EVENTS = [
  "auth.login_succeeded",
  "auth.login_failed",
  "auth.login_locked",
  "authz.denied",
  "input.invalid",
  "webhook.signature_invalid",
  "ai.blocked",
  "ai.budget_exceeded",
] as const;
export type SecurityEvent = (typeof SECURITY_EVENTS)[number];

export const SECURITY_OUTCOMES = ["success", "denied", "error"] as const;
export type SecurityOutcome = (typeof SECURITY_OUTCOMES)[number];

export interface SecurityEventInput {
  event: SecurityEvent;
  outcome: SecurityOutcome;
  /** user id hoặc `anonymous`; không email/tên thật. */
  actor?: string;
  targetType?: string;
  targetId?: string;
  sourceIp?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

/** Trần độ dài của chuỗi ĐÃ GHI (schema `security-event.schema.json`); cả hai trường đều do client gửi. */
const UA_MAX = 256;
const REQUEST_ID_MAX = 128;

/** `[TRUNCATED]` đứng yên qua `escapeString` và ngắn hơn mọi trần: đường lùi cuối cùng của `bounded`. */
const TRUNCATED = "[TRUNCATED]";

/** Áp `escapeString` tới khi chuỗi không đổi nữa (che/thoát một lần có thể tạo ra mẫu mới cho lần sau). */
function settle(s: string, preserveUuid: boolean): string {
  let cur = s;
  for (let i = 0; i < 4; i++) {
    const next = escapeString(cur, preserveUuid);
    if (next === cur) break;
    cur = next;
  }
  return cur;
}

/**
 * Chuỗi do client gửi (UA, mã yêu cầu) vào dòng log với độ dài ĐÃ GHI ≤ `max`, và đứng yên qua lần `escapeString` thứ hai
 * của logger (nên không nở thêm, không đổi nội dung):
 * 1. Cắt THÔ ở `4 * max` TRƯỚC khi thoát: regex che email/bí mật của logger tốn thời gian bình phương theo độ dài, nên
 *    chuỗi dài chục nghìn ký tự không được tới đó (webhook không cần đăng nhập, không giới hạn tần suất).
 * 2. Thoát/che tới khi ổn định, RỒI cắt ở `max`: cắt trước khi thoát thì UA nhiều tab/xuống dòng nở ra gấp đôi.
 * 3. Bỏ đuôi cắt dở (cặp surrogate, chuỗi thoát `\\u00`), rồi bỏ dần ký tự cuối tới khi chuỗi đứng yên (cắt giữa
 *    `[REDACTED]` hay `?sig=` có thể dựng lại cả cụm ở lần che sau); không đứng yên được thì ghi `[TRUNCATED]`.
 */
function bounded(
  value: string | null | undefined,
  max: number,
  preserveUuid = false,
) {
  if (value == null) return null;
  let s = settle(value.slice(0, 4 * max), preserveUuid).slice(0, max);
  for (let i = 0; i < 16; i++) {
    s = s.replace(/[\ud800-\udbff]$/, "").replace(/\\u[0-9a-f]{0,3}$/i, "");
    if (escapeString(s, preserveUuid) === s) return s;
    s = s.slice(0, -1);
  }
  return TRUNCATED;
}

/** Dòng log chuẩn: mọi trường luôn có mặt (null khi chưa biết) để máy kiểm đủ trường. */
export function securityEventFields(e: SecurityEventInput) {
  return {
    event: e.event,
    actor: e.actor ?? "anonymous",
    target_type: e.targetType ?? null,
    target_id: e.targetId ?? null,
    outcome: e.outcome,
    source_ip: e.sourceIp ?? null,
    user_agent: bounded(e.userAgent, UA_MAX),
    // Mã yêu cầu là UUID khi do server cấp: giữ nguyên (logger cũng giữ UUID ở khoá `*_id`).
    request_id: bounded(e.requestId, REQUEST_ID_MAX, true),
    security_event: true,
  };
}

export function logSecurityEvent(log: Logger, e: SecurityEventInput): void {
  const level = e.outcome === "success" ? "info" : "warn";
  log[level](`security event: ${e.event}`, securityEventFields(e));
}
