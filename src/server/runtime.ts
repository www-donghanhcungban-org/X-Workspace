import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { setAuditContextProvider } from "../audit/record";
import { UUID } from "../auth/access";

import { loadEnv, processEnv } from "../config/env";
import { getAuth } from "../auth/server";
import { trustedClientIp } from "../http/client-ip";
import { createContainer, type Container } from "./container";

let container: Container | undefined;

interface RequestWhere {
  sourceIp: string | null;
  userAgent: string | null;
  requestId: string | null;
}

/**
 * Nguồn duy nhất của "ở đâu" (IP tin cậy, user-agent, mã yêu cầu) cho audit trail và sự kiện bảo mật. IP chỉ lấy từ
 * header proxy đã cấu hình (`CLIENT_IP_HEADER`); không cấu hình thì null (không tin `X-Forwarded-For` do client gửi).
 * Ngoài phạm vi request (job nền) thì `undefined`.
 */
async function readRequestWhere(
  ipHeader: string | undefined,
): Promise<RequestWhere | undefined> {
  try {
    const h = await headers();
    return {
      sourceIp: trustedClientIp(h, ipHeader),
      userAgent: h.get("user-agent"),
      requestId: h.get("x-request-id"),
    };
  } catch {
    return undefined;
  }
}

/**
 * "Ở đâu" của request đang chạy cho sự kiện bảo mật phát từ server action (SEC-LOG-002). Ngoài phạm vi request thì trả
 * null cả ba. Đọc cấu hình mỗi lần (~30 µs, đo ở review #182) để không bắt buộc dựng container chỉ để ghi log.
 */
export async function requestSecurityInfo(): Promise<RequestWhere> {
  let ipHeader: string | undefined;
  try {
    ipHeader = loadEnv(processEnv()).CLIENT_IP_HEADER;
  } catch {
    // Cấu hình hỏng: vẫn giữ UA và mã yêu cầu, bỏ IP (thất bại đóng).
  }
  return (
    (await readRequestWhere(ipHeader)) ?? {
      sourceIp: null,
      userAgent: null,
      requestId: null,
    }
  );
}

/** Một container dùng chung trong tiến trình; dựng lúc có request đầu tiên, không phải lúc import. */
export function getContainer(): Container {
  if (!container) {
    const config = loadEnv(processEnv());
    container = createContainer(config);
    // Audit trail cần "ở đâu" (IP, user-agent) của request đang chạy; dịch vụ không biết framework nên đăng ký ở đây.
    setAuditContextProvider(() => readRequestWhere(config.CLIENT_IP_HEADER));
  }
  return container;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

/** Người dùng hiện tại, hoặc `null` nếu chưa đăng nhập. */
export async function currentUser(): Promise<SessionUser | null> {
  // `headers()` trước: đánh dấu trang là động để lúc build không dựng auth (build không có bí mật).
  const h = await headers();
  const session = await getAuth().api.getSession({ headers: h });
  if (!session) return null;
  const { id, email, name } = session.user;
  return { id, email, name };
}

/**
 * Trang/action trong một workspace: cần đăng nhập VÀ là thành viên. Không phải thành viên, id không
 * phải UUID hay workspace không tồn tại đều cho cùng một kết quả (notFound) để không lộ workspace có thật.
 */
export async function requireWorkspace(workspaceId: string) {
  const user = await requireUser();
  if (!UUID.test(workspaceId)) notFound();
  const mine = await getContainer().services.workspaces.listForUser(user.id);
  const workspace = mine.find((w) => w.id === workspaceId);
  if (!workspace) notFound();
  return { user, workspace };
}

/** Dùng ở trang/action cần đăng nhập: chưa đăng nhập thì chuyển tới /login. */
export async function requireUser(): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}
