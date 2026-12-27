// Nhật ký sự kiện đăng nhập: mỗi sự kiện một dòng JSON ra stdout (SEC-LOG-001, SEC-LOG-002). Kiểu dữ liệu không có chỗ
// cho email, mật khẩu hay token. Không trường nào chép nguyên văn từ request, nên người gửi không chèn được dòng log giả.
import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";

export interface AuditEvent {
  // `auth.lockout` ghi một lần khi khoá bắt đầu; lần thử bị từ chối vì đang khoá là `auth.login` với reason `locked`.
  event: "auth.login" | "auth.lockout" | "auth.logout";
  outcome: "success" | "denied";
  reason?: "invalid_credentials" | "locked" | "ip_locked";
  actor?: string; // id nội bộ của người dùng, chỉ có khi đã xác thực
  account_ref?: string; // HMAC của email đã gửi (login-limit.ts)
  known_device?: boolean; // lần thử được đếm riêng theo thiết bị đã từng đăng nhập đúng
  lock_seconds?: number;
}

export type AuditSink = (line: string) => void;
export const stdoutSink: AuditSink = (line) => console.log(line);

// Chỉ giữ các cụm `Tên/phiên.bản` ngắn: đủ để nhận ra trình duyệt, không đủ chỗ mang email hay token.
export function clientName(header: string | undefined): string | null {
  const parts = (header ?? "").match(/(?<![^\s])[A-Za-z]{1,20}\/\d{1,4}(?:\.\d{1,6}){0,3}(?![^\s])/g);
  return parts ? parts.slice(0, 6).join(" ") : null;
}

// Các dòng của cùng một request chung mã. Mã do máy chủ sinh, không lấy từ header.
const requestIds = new WeakMap<IncomingMessage, string>();

function requestId(req: IncomingMessage): string {
  const id = requestIds.get(req) ?? randomUUID();
  requestIds.set(req, id);
  return id;
}

// Địa chỉ khách: địa chỉ của kết nối TCP. X-Forwarded-For do người gửi đặt được nên chỉ dùng khi `trustProxy`, và chỉ
// phần tử cuối (do proxy tin cậy ghi); phần tử cuối không phải địa chỉ IP thì dùng địa chỉ kết nối.
// Một số proxy ghi kèm cổng: "1.2.3.4:5678", "[2001:db8::1]:443". IPv6 không ngoặc thì không tách được cổng.
const HOST_PORT = /^(?:\[([^\]]*:[^\]]*)\](?::\d{1,5})?|([\d.]+):\d{1,5})$/;

export function clientAddress(req: IncomingMessage, trustProxy: boolean): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (trustProxy && typeof forwarded === "string") {
    const last = forwarded.slice(forwarded.lastIndexOf(",") + 1).trim();
    const parts = HOST_PORT.exec(last);
    const host = parts?.[1] ?? parts?.[2] ?? last;
    if (isIP(host) && !host.includes("%")) return host;
  }
  return req.socket.remoteAddress ?? "";
}

export function auditLine(req: IncomingMessage, event: AuditEvent, trustProxy = false): string {
  const ip = clientAddress(req, trustProxy);
  return JSON.stringify({
    timestamp: new Date().toISOString(),
    level: "info",
    ...event,
    source_ip: isIP(ip) ? ip : null,
    user_agent: clientName(req.headers["user-agent"]),
    request_id: requestId(req),
  });
}
