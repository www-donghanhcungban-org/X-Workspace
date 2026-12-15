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

/**
 * Thoát ký tự điều khiển (và che email/số điện thoại) TRƯỚC, cắt SAU: cắt trước khi thoát thì một UA nhiều tab/xuống
 * dòng nở ra gấp đôi và vượt trần. Logger thoát lại chuỗi này nhưng việc đó không đổi gì (chuỗi đã sạch).
 */
function bounded(
  value: string | null | undefined,
  max: number,
  preserveUuid = false,
) {
  return value == null ? null : escapeString(value, preserveUuid).slice(0, max);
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
