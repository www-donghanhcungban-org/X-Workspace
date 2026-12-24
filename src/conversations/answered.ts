import { and, eq } from "drizzle-orm";

import type { Db } from "../auth/members";
import { actionLedger, conversations } from "../db/schema";

/**
 * Đã gửi trả lời và từ đó khách chưa nhắn thêm. Tin vừa gửi chỉ vào `messages` ở lượt đồng bộ sau (tối đa khoảng 5 phút), nên
 * nhìn lịch sử tin thì tưởng khách vẫn đang chờ. Sổ gửi biết ngay.
 */
export async function answeredSinceLastIncoming(
  db: Pick<Db, "select">,
  workspaceId: string,
  conversationId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: actionLedger.id })
    .from(actionLedger)
    .innerJoin(
      conversations,
      and(
        eq(conversations.id, actionLedger.conversationId),
        eq(
          conversations.incomingRevision,
          actionLedger.contextIncomingRevision,
        ),
      ),
    )
    .where(
      and(
        eq(actionLedger.workspaceId, workspaceId),
        eq(actionLedger.conversationId, conversationId),
        eq(actionLedger.state, "confirmed"),
      ),
    )
    .limit(1);
  return row !== undefined;
}
