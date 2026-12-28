import {
  type SQL,
  type SQLWrapper,
  and,
  eq,
  exists,
  inArray,
  lt,
  notExists,
  sql,
} from "drizzle-orm";

import type { Db } from "../auth/members";
import {
  conversations,
  inboxItems,
  loginThrottle,
  messages,
  session,
  verification,
  workspaces,
} from "../db/schema";

const DAY_MS = 86_400_000;
export const DEFAULT_INBOX_DAYS = 365;
const DEFAULT_BATCH = 5000;
/** Phiên/mã xác minh hết hạn được giữ thêm chừng này trước khi xoá (tránh xoá sát lúc đang dùng). */
const AUTH_GRACE_MS = DAY_MS;
const THROTTLE_STALE_MS = DAY_MS;

export interface PurgeResult {
  inboxItems: number;
  messages: number;
  conversations: number;
  /** Blob bằng chứng mồ côi đã xoá (cùng tệp nếu không nơi nào khác dùng). */
  evidenceBlobs: number;
  sessions: number;
  verifications: number;
  loginThrottle: number;
  /** Còn tin quá hạn chưa xoá hết (đã chạm trần lô); lần chạy sau xoá tiếp. */
  more: boolean;
}

/**
 * Thực thi thời hạn lưu dữ liệu (PROJECT.md §5): tin hộp thư/tin nhắn quá hạn của từng workspace (mặc định 365 ngày,
 * owner đổi được hoặc giữ vô thời hạn — D-010), phiên và mã xác minh hết hạn,
 * bộ đếm đăng nhập cũ. Xoá theo lô để không giữ khoá bảng lâu; chạy lại an toàn (lũy đẳng).
 *
 * Lưu ý: nếu nhà cung cấp vẫn trả lại tin cũ hơn hạn khi đồng bộ, tin đó sẽ được nhập lại rồi bị xoá ở
 * lần dọn sau; đồng bộ chỉ hỏi tin gần đây nên hiếm gặp.
 */
export function createRetentionService({
  db,
  evidence,
}: {
  db: Db;
  /**
   * Có thì sau khi xoá tin (bản sao bằng chứng của chúng đã tự xoá theo khoá ngoại), dọn blob không còn lần xuất hiện nào
   * và tệp của nó: nội dung tin không được sống lâu hơn hạn lưu (H5).
   */
  evidence?: {
    sweepOrphanBlobs(input?: {
      limit?: number;
    }): Promise<{ blobs: number; files: number }>;
  };
}) {
  return {
    async purgeExpired({
      now = new Date(),
      inboxDays = DEFAULT_INBOX_DAYS,
      batchSize = DEFAULT_BATCH,
    }: {
      now?: Date;
      inboxDays?: number;
      batchSize?: number;
    } = {}): Promise<PurgeResult> {
      if (!Number.isInteger(inboxDays) || inboxDays < 1)
        throw new Error("inboxDays phải là số nguyên dương");
      if (!Number.isInteger(batchSize) || batchSize < 1)
        throw new Error("batchSize phải là số nguyên dương");

      // Hạn tính theo từng workspace (D-010): số ngày riêng hoặc mặc định; workspace giữ vô thời hạn thì bỏ qua.
      const cutoff = sql`(${now.toISOString()}::timestamptz - make_interval(days => coalesce(${workspaces.inboxRetentionDays}, ${inboxDays}::int)))`;
      const purgeable = eq(workspaces.retainInboxForever, false);
      // Danh sách ứng viên có thể đã cũ. Giữ chính sách ổn định đến hết
      // giao dịch, luôn khóa workspace trước hội thoại và tin nhắn.
      async function lockPolicies(tx: Db, rows: { workspaceId: string }[]) {
        await tx
          .select({ id: workspaces.id })
          .from(workspaces)
          .where(
            inArray(workspaces.id, [
              ...new Set(rows.map((row) => row.workspaceId)),
            ]),
          )
          .orderBy(workspaces.id)
          .for("share");
      }
      // Điều kiện nằm ngay trong DELETE để kiểm cả phiên bản hàng vừa được cập nhật.
      const stillExpired = (
        workspaceId: SQLWrapper,
        condition: SQL | undefined,
      ) =>
        exists(
          db
            .select({ id: workspaces.id })
            .from(workspaces)
            .where(and(eq(workspaces.id, workspaceId), purgeable, condition)),
        );
      const expiredInbox = sql`${inboxItems.receivedAt} < ${cutoff}`;
      const expiredMessage = sql`${messages.sentAt} < ${cutoff}`;
      const ids = await db
        .select({ workspaceId: inboxItems.workspaceId, id: inboxItems.id })
        .from(inboxItems)
        .innerJoin(workspaces, eq(workspaces.id, inboxItems.workspaceId))
        .where(and(purgeable, expiredInbox))
        .orderBy(inboxItems.receivedAt)
        .limit(batchSize + 1);
      const batch = ids.slice(0, batchSize);
      const deletedInbox =
        batch.length === 0
          ? []
          : await db.transaction(async (tx) => {
              await lockPolicies(tx, batch);
              return tx
                .delete(inboxItems)
                .where(
                  and(
                    inArray(
                      inboxItems.id,
                      batch.map((row) => row.id),
                    ),
                    stillExpired(inboxItems.workspaceId, expiredInbox),
                  ),
                )
                .returning({ id: inboxItems.id });
            });

      const authCutoff = new Date(now.getTime() - AUTH_GRACE_MS);
      const sessions = await db
        .delete(session)
        .where(lt(session.expiresAt, authCutoff))
        .returning({ id: session.id });
      const verifications = await db
        .delete(verification)
        .where(lt(verification.expiresAt, authCutoff))
        .returning({ id: verification.id });
      const throttles = await db
        .delete(loginThrottle)
        .where(
          lt(
            loginThrottle.updatedAt,
            new Date(now.getTime() - THROTTLE_STALE_MS),
          ),
        )
        .returning({ key: loginThrottle.keyHash });

      // Tin nhắn theo hội thoại (ADR-0002): cùng hạn, tính từ lúc tin được gửi.
      const msgIds = await db
        .select({
          workspaceId: messages.workspaceId,
          id: messages.id,
          conversationId: messages.conversationId,
        })
        .from(messages)
        .innerJoin(workspaces, eq(workspaces.id, messages.workspaceId))
        .where(and(purgeable, expiredMessage))
        .orderBy(messages.sentAt)
        .limit(batchSize + 1);
      const msgBatch = msgIds.slice(0, batchSize);
      const deletedMessages =
        msgBatch.length === 0
          ? []
          : await db.transaction(async (tx) => {
              await lockPolicies(tx, msgBatch);
              // Xóa hội thoại lấy khóa cha trước khi cascade tin. Cùng thứ tự để tránh khóa chéo với trigger phiên bản.
              const parents = [
                ...new Set(msgBatch.map((row) => row.conversationId)),
              ].sort();
              await tx
                .select({ id: conversations.id })
                .from(conversations)
                .where(inArray(conversations.id, parents))
                .orderBy(conversations.id)
                .for("update");
              return tx
                .delete(messages)
                .where(
                  and(
                    inArray(
                      messages.id,
                      msgBatch.map((row) => row.id),
                    ),
                    stillExpired(messages.workspaceId, expiredMessage),
                  ),
                )
                .returning({ id: messages.id });
            });
      // Chỉ xóa hội thoại rỗng để cascade không xóa vượt lô, kể cả khi mọi tin đều cũ.
      const expiredConversation = and(
        sql`coalesce(${conversations.lastMessageAt}, ${conversations.createdAt}) < ${cutoff}`,
        notExists(
          db
            .select({ one: sql`1` })
            .from(messages)
            .where(eq(messages.conversationId, conversations.id)),
        ),
      );
      const convIds = await db
        .select({
          workspaceId: conversations.workspaceId,
          id: conversations.id,
        })
        .from(conversations)
        .innerJoin(workspaces, eq(workspaces.id, conversations.workspaceId))
        .where(and(purgeable, expiredConversation))
        .orderBy(conversations.id)
        .limit(batchSize);
      const deletedConversations =
        convIds.length === 0
          ? []
          : await db.transaction(async (tx) => {
              await lockPolicies(tx, convIds);
              const candidates = inArray(
                conversations.id,
                convIds.map((row) => row.id),
              );
              await tx
                .select({ id: conversations.id })
                .from(conversations)
                .where(candidates)
                .orderBy(conversations.id)
                .for("update");
              // Lệnh riêng sau khi đợi khóa cha để thấy cả tin vừa commit
              // dù lastMessageAt chưa đổi. Khóa cha chặn INSERT qua khóa ngoại.
              return tx
                .delete(conversations)
                .where(
                  and(
                    candidates,
                    stillExpired(
                      conversations.workspaceId,
                      expiredConversation,
                    ),
                  ),
                )
                .returning({ id: conversations.id });
            });

      const swept = evidence
        ? await evidence.sweepOrphanBlobs({ limit: batchSize })
        : { blobs: 0, files: 0 };

      return {
        evidenceBlobs: swept.blobs,
        inboxItems: deletedInbox.length,
        messages: deletedMessages.length,
        conversations: deletedConversations.length,
        sessions: sessions.length,
        verifications: verifications.length,
        loginThrottle: throttles.length,
        more: ids.length > batchSize || msgIds.length > batchSize,
      };
    },
  };
}
