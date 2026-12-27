import { and, eq, inArray, ne, gte, notExists, sql } from "drizzle-orm";
import { DEFAULT_AI_BUDGET } from "../ai/gateway";
import { getRole, type Db } from "../auth/members";
import { can } from "../auth/permissions";
import { ForbiddenError } from "../auth/errors";
import {
  actionLedger,
  agentTasks,
  aiDisclosures,
  drafts,
  inboxItems,
  posts,
  members,
} from "../db/schema";
import { requireFeature } from "../modules/require-feature";

/** Số liệu chỉ đọc. Không lấy văn bản nháp, tên khách, định danh, khóa hoặc kết quả task. */
export async function dockSummary(
  db: Db,
  input: {
    actorId: string;
    workspaceId: string;
    hermesWorkspace?: string;
    ai: boolean;
  },
) {
  const { actorId, workspaceId } = input;
  return db.transaction(
    async (tx) => {
      const role = await getRole(tx, workspaceId, actorId);
      if (!role || !can(role, "inbox.read")) throw new ForbiddenError();
      for (const id of ["core.inbox", "core.posts"])
        await requireFeature(tx, { workspaceId, id });
      const active = tx
        .select({ id: actionLedger.id })
        .from(actionLedger)
        .where(
          and(
            eq(actionLedger.workspaceId, workspaceId),
            eq(actionLedger.draftId, drafts.id),
            inArray(actionLedger.state, [
              "queued",
              "dispatching",
              "cancel_requested",
              "send_unknown",
              "confirmed",
            ]),
          ),
        );
      const ai = input.ai && can(role, "workspace.settings");
      // Tổng và điều kiện quyền dùng cùng một câu SELECT. Đã mất hoặc đổi vai thì không trả hàng nào.
      const [row] = await tx
        .select({
          drafts: tx.$count(
            drafts,
            and(
              eq(drafts.workspaceId, workspaceId),
              eq(drafts.status, "open"),
              notExists(active),
            ),
          ),
          inbox: tx.$count(
            inboxItems,
            and(
              eq(inboxItems.workspaceId, workspaceId),
              eq(inboxItems.status, "open"),
            ),
          ),
          posts: tx.$count(
            posts,
            and(
              eq(posts.workspaceId, workspaceId),
              inArray(posts.status, ["failed", "partial", "send_unknown"]),
            ),
          ),
          uncertain: can(role, "actions.resolve")
            ? tx.$count(
                actionLedger,
                and(
                  eq(actionLedger.workspaceId, workspaceId),
                  eq(actionLedger.state, "send_unknown"),
                ),
              )
            : sql<null>`null`,
          hermes:
            can(role, "tasks.manage") && workspaceId === input.hermesWorkspace
              ? tx.$count(
                  agentTasks,
                  and(
                    eq(agentTasks.workspaceId, workspaceId),
                    eq(agentTasks.actorId, actorId),
                    inArray(agentTasks.state, [
                      "queued",
                      "submitting",
                      "running",
                      "waiting_approval",
                      "cancel_requested",
                      "admission_unknown",
                      "runtime_unknown",
                    ]),
                  ),
                )
              : sql<null>`null`,
          calls: ai
            ? tx.$count(
                aiDisclosures,
                and(
                  eq(aiDisclosures.workspaceId, workspaceId),
                  ne(aiDisclosures.status, "blocked"),
                  gte(
                    aiDisclosures.createdAt,
                    sql`now() - interval '24 hours'`,
                  ),
                ),
              )
            : sql<null>`null`,
        })
        .from(members)
        .where(
          and(
            eq(members.workspaceId, workspaceId),
            eq(members.userId, actorId),
            eq(members.role, role),
          ),
        );
      if (!row) throw new ForbiddenError();
      return { ...row, limit: ai ? DEFAULT_AI_BUDGET.maxCallsPerDay : null };
    },
    { accessMode: "read only" },
  );
}
