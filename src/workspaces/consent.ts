import { and, desc, eq } from "drizzle-orm";

import { textHashOf } from "../actions/text-hash";
import type { Db } from "../auth/members";
import { consents, type ConsentPurpose } from "../db/schema";

/** Phiên bản văn bản đồng ý; đổi nội dung văn bản thì đổi hằng này (CMP-VN-001). */
export const CONSENT_POLICY_VERSION = "2026-11-24";

/**
 * Văn bản người dùng thấy khi bật AI đám mây (CMP-VN-001: loại dữ liệu, mục đích, bên nhận). Băm sha256 của đúng chuỗi
 * này lưu ở `consents.ui_snapshot_hash`: sửa chữ mà quên đổi `CONSENT_POLICY_VERSION` bị test bắt.
 */
export const CONSENT_TEXT: Record<ConsentPurpose, string> = {
  ai_cloud:
    "Cho phép gửi trích đoạn tin nhắn và tài liệu của workspace này tới dịch vụ AI đám mây do máy chủ cấu hình, chỉ để trả lời câu hỏi bạn đặt ra. Số điện thoại, email, số căn cước và địa chỉ bị che trước khi gửi. Bạn chịu trách nhiệm có căn cứ pháp lý và đã thông báo cho người nhắn tin. Bạn rút lại được bất cứ lúc nào ở cùng trang này; rút xong, không có trích đoạn nào được gửi nữa.",
  agent_tasks:
    "Tôi liên kết tài khoản Telegram đang hiển thị để giao việc cho Hermes của workspace này. Nội dung lệnh tôi gửi sẽ được lưu trong X-Workspace và chuyển tới Hermes cùng nhà cung cấp mô hình do máy chủ cấu hình; ứng dụng che các mẫu số điện thoại, email, căn cước và địa chỉ trước khi chuyển. Bot gửi mã việc, trạng thái và đường dẫn kết quả về đúng hội thoại riêng đã liên kết. Hermes có thể dùng công cụ theo cấu hình của máy chạy; bản nền chưa giới hạn từng công cụ theo từng lệnh. Tôi chỉ giao việc trong phạm vi đã chuẩn bị cho máy chạy đó. Thu hồi liên kết chặn lệnh mới và yêu cầu dừng việc đang chạy; không hoàn tác tác động đã xảy ra. Nội dung lệnh và kết quả trong X-Workspace được dọn sau 30 ngày; bản sao tại Hermes và Telegram cần được quản lý riêng.",
};

export const AGENT_CONSENT_POLICY_VERSION = "2026-12-06";

export const consentTextHash = (p: ConsentPurpose): string =>
  textHashOf(CONSENT_TEXT[p]);

type Row = typeof consents.$inferSelect;
export interface ConsentState {
  /** Đang được đồng ý: dòng mới nhất là dòng cấp. Không có dòng nào = chưa đồng ý. */
  granted: boolean;
  latest: Row | null;
}

/** Trạng thái hiện tại = dòng mới nhất của (workspace, mục đích). */
export async function currentConsent(
  db: Db,
  workspaceId: string,
  purpose: ConsentPurpose,
  subjectId?: string,
): Promise<ConsentState> {
  const [latest] = await db
    .select()
    .from(consents)
    .where(
      and(
        eq(consents.workspaceId, workspaceId),
        eq(consents.purposeId, purpose),
        subjectId === undefined ? undefined : eq(consents.subjectId, subjectId),
      ),
    )
    .orderBy(desc(consents.createdAt), desc(consents.id))
    .limit(1);
  return {
    granted: latest !== undefined && latest.withdrawnAt === null,
    latest: latest ?? null,
  };
}

/** Cấp đồng ý: thêm một dòng mới (không sửa dòng cũ). Gọi trong cùng giao dịch với thay đổi cờ. */
export async function recordGrant(
  db: Db,
  input: {
    workspaceId: string;
    subjectId: string;
    purpose: ConsentPurpose;
    now: Date;
    channel?: string;
  },
): Promise<Row> {
  const prev = await currentConsent(
    db,
    input.workspaceId,
    input.purpose,
    input.purpose === "agent_tasks" ? input.subjectId : undefined,
  );
  const createdAt = afterLatest(input.now, prev.latest);
  const [row] = await db
    .insert(consents)
    .values({
      workspaceId: input.workspaceId,
      subjectId: input.subjectId,
      purposeId: input.purpose,
      policyVersion:
        input.purpose === "agent_tasks"
          ? AGENT_CONSENT_POLICY_VERSION
          : CONSENT_POLICY_VERSION,
      grantedAt: createdAt,
      channel: input.channel ?? "web",
      uiSnapshotHash: consentTextHash(input.purpose),
      withdrawnAt: null,
      createdAt,
    })
    .returning();
  return row!;
}

/**
 * Rút đồng ý: thêm một dòng mới giữ nguyên `granted_at` của lần cấp, `withdrawn_at` = bây giờ. Không có lần cấp đang
 * hiệu lực thì không làm gì (trả null): rút hai lần không tạo dòng thừa.
 */
export async function recordWithdrawal(
  db: Db,
  input: {
    workspaceId: string;
    subjectId: string;
    purpose: ConsentPurpose;
    now: Date;
    channel?: string;
  },
): Promise<Row | null> {
  const prev = await currentConsent(
    db,
    input.workspaceId,
    input.purpose,
    input.purpose === "agent_tasks" ? input.subjectId : undefined,
  );
  if (!prev.granted || !prev.latest) return null;
  const createdAt = afterLatest(input.now, prev.latest);
  const [row] = await db
    .insert(consents)
    .values({
      workspaceId: input.workspaceId,
      subjectId: input.subjectId,
      purposeId: input.purpose,
      policyVersion: prev.latest.policyVersion,
      grantedAt: prev.latest.grantedAt,
      channel: input.channel ?? "web",
      uiSnapshotHash: consentTextHash(input.purpose),
      withdrawnAt: createdAt,
      createdAt,
    })
    .returning();
  return row!;
}

/** Dòng mới luôn đứng sau dòng trước dù đồng hồ lệch hoặc hai lần ghi trong cùng một mili giây. */
function afterLatest(now: Date, latest: Row | null): Date {
  if (!latest) return now;
  const min = latest.createdAt.getTime() + 1;
  return now.getTime() >= min ? now : new Date(min);
}
