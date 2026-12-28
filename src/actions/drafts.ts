import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";

import { requireAction, UUID } from "../auth/access";
import { ConflictError, NotFoundError } from "../auth/errors";
import type { Db } from "../auth/members";
import { answeredSinceLastIncoming } from "../conversations/answered";
import {
  actionLedger,
  conversations,
  draftVersions,
  drafts,
  type ActionState,
  type DraftSource,
  type DraftStatus,
} from "../db/schema";
import { ValidationError } from "../providers/types";
import { DRAFT_TEXT_MESSAGE, MAX_DRAFT_CHARS } from "./limits";

export { MAX_DRAFT_CHARS };
/** Hành động gửi đang dở hoặc chưa rõ kết quả: tin có thể đã đi, nên không cho bỏ nháp. */
const PENDING_SEND: ActionState[] = [
  "dispatching",
  "cancel_requested",
  "send_unknown",
];

export interface DraftVersionView {
  version: number;
  text: string;
  source: DraftSource;
  createdBy: string;
  createdAt: Date;
}

export interface DraftView {
  id: string;
  conversationId: string;
  status: DraftStatus;
  currentVersion: number;
  /** Nội dung của phiên bản hiện tại. */
  text: string;
  source: DraftSource;
  createdBy: string;
  updatedAt: Date;
}

function cleanText(raw: string): string {
  if (typeof raw !== "string")
    throw new ValidationError("Nội dung không hợp lệ");
  // Cùng phép với `normalizeDraftText` (schema form ở client): giữ lời gọi NFC ở lớp biên dịch vụ (UX-CONTENT-002).
  const text = raw.normalize("NFC").trim();
  if (text === "" || text.length > MAX_DRAFT_CHARS)
    throw new ValidationError(DRAFT_TEXT_MESSAGE);
  return text;
}

/** Hành động gửi còn sống: nháp của nó không được đóng ngầm. */
const LIVE_SEND: ActionState[] = ["queued", ...PENDING_SEND];

/**
 * Người vừa lưu hoặc vừa gửi bản của mình thì đóng nháp AI chưa ai sửa ở cùng hội thoại. Nếu để lại, gửi xong bản của người thì nháp AI cũ
 * hiện lại kèm nút gửi, dù nó trả lời câu hỏi trước. Nháp người đã sửa hoặc đang chờ gửi thì giữ nguyên.
 */
export async function closeUntouchedAiDrafts(
  tx: Pick<Db, "select" | "update">,
  mine: typeof drafts.$inferSelect,
  at: Date,
): Promise<void> {
  // Khoá dòng nháp trước rồi mới xem sổ gửi: yêu cầu gửi đang ghi dở phải xong trước (khoá ngoại tới nháp).
  const open = await tx
    .select({ id: drafts.id })
    .from(drafts)
    .innerJoin(
      draftVersions,
      and(
        eq(draftVersions.draftId, drafts.id),
        eq(draftVersions.version, drafts.currentVersion),
      ),
    )
    .where(
      and(
        eq(drafts.conversationId, mine.conversationId),
        eq(drafts.workspaceId, mine.workspaceId),
        eq(drafts.status, "open"),
        eq(draftVersions.source, "ai"),
        ne(drafts.id, mine.id),
      ),
    )
    .for("update", { of: drafts });
  if (open.length === 0) return;
  const ids = open.map((d) => d.id);
  const live = await tx
    .select({ id: actionLedger.draftId })
    .from(actionLedger)
    .where(
      and(
        inArray(actionLedger.draftId, ids),
        inArray(actionLedger.state, LIVE_SEND),
      ),
    );
  const stale = ids.filter((id) => !live.some((a) => a.id === id));
  if (stale.length > 0)
    await tx
      .update(drafts)
      .set({ status: "discarded", updatedAt: at })
      .where(inArray(drafts.id, stale));
}

/** Ném xung đột nếu hội thoại đang có nháp mở. */
export async function assertNoOpenDraft(
  db: Pick<Db, "select">,
  workspaceId: string,
  conversationId: string,
): Promise<void> {
  const [open] = await db
    .select({ id: drafts.id })
    .from(drafts)
    .where(
      and(
        eq(drafts.conversationId, conversationId),
        eq(drafts.workspaceId, workspaceId),
        eq(drafts.status, "open"),
      ),
    )
    .limit(1);
  if (open) throw new ConflictError("draft_exists", "Hội thoại đã có nháp mở");
}

/**
 * Nháp còn mở mà chính người này vừa lưu đúng chữ đó. Phản hồi của lần lưu trước có thể đã mất trên đường về và người dùng bấm lại:
 * tạo thêm nháp giống hệt thì gửi xong bản này, bản kia hiện lại kèm nút gửi và khách có thể nhận tin hai lần.
 */
async function sameOpenDraft(
  tx: Pick<Db, "select">,
  mine: {
    workspaceId: string;
    conversationId: string;
    actorId: string;
    text: string;
  },
): Promise<typeof drafts.$inferSelect | undefined> {
  const [same] = await tx
    .select({ draft: drafts })
    .from(drafts)
    .innerJoin(
      draftVersions,
      and(
        eq(draftVersions.draftId, drafts.id),
        eq(draftVersions.version, drafts.currentVersion),
      ),
    )
    .where(
      and(
        eq(drafts.conversationId, mine.conversationId),
        eq(drafts.workspaceId, mine.workspaceId),
        eq(drafts.status, "open"),
        eq(draftVersions.source, "human"),
        eq(draftVersions.createdBy, mine.actorId),
        eq(draftVersions.text, mine.text),
      ),
    )
    .orderBy(desc(drafts.updatedAt), desc(drafts.id))
    .limit(1);
  return same?.draft;
}

/**
 * Đưa nháp đã có lên đầu khi người dùng lưu lại đúng chữ đó: trang hiện nháp mở có `updatedAt` mới nhất, không đưa lên thì người vừa
 * bấm lưu thấy (và có thể gửi) nháp người khác chen vào giữa. Không trả gì nếu nháp vừa đổi phiên bản hoặc vừa đóng.
 */
async function bringToFront(
  tx: Pick<Db, "update">,
  draft: typeof drafts.$inferSelect,
  at: Date,
): Promise<typeof drafts.$inferSelect | undefined> {
  const [row] = await tx
    .update(drafts)
    .set({ updatedAt: at })
    .where(
      and(
        eq(drafts.id, draft.id),
        eq(drafts.currentVersion, draft.currentVersion),
        eq(drafts.status, "open"),
      ),
    )
    .returning();
  return row;
}

/**
 * Bản nháp có phiên bản. Mọi lần sửa tạo phiên bản mới (không ghi đè) và dùng khoá lạc quan: sửa phải nêu phiên bản đang
 * dựa vào, hai người sửa cùng lúc thì người sau nhận xung đột thay vì lặng lẽ đè lên bản của người kia.
 * `source: "ai"` chỉ do mã server truyền vào (gợi ý của mô hình); người vẫn phải duyệt trước khi gửi.
 */
export function createDraftService({
  db,
  now = () => new Date(),
}: {
  db: Db;
  now?: () => Date;
}) {
  async function load(workspaceId: string, draftId: string) {
    if (!UUID.test(draftId)) throw new NotFoundError();
    const [d] = await db
      .select()
      .from(drafts)
      .where(and(eq(drafts.id, draftId), eq(drafts.workspaceId, workspaceId)));
    if (!d) throw new NotFoundError();
    return d;
  }

  async function view(d: typeof drafts.$inferSelect): Promise<DraftView> {
    const [v] = await db
      .select()
      .from(draftVersions)
      .where(
        and(
          eq(draftVersions.draftId, d.id),
          eq(draftVersions.version, d.currentVersion),
        ),
      );
    return {
      id: d.id,
      conversationId: d.conversationId,
      status: d.status,
      currentVersion: d.currentVersion,
      text: v!.text,
      source: v!.source,
      createdBy: d.createdBy,
      updatedAt: d.updatedAt,
    };
  }

  const service = {
    async create(input: {
      actorId: string;
      workspaceId: string;
      conversationId: string;
      text: string;
      source?: DraftSource;
      /** Mã nháp cấp cho ô soạn mới, giữ nguyên khi phản hồi bị mất. Chỉ dành cho nháp người viết. */
      creationId?: string;
      /** Bấm lưu lại từ cùng ô sau một lần báo lỗi. Không thay cho kiểm tra quyền và phiên bản. */
      retry?: boolean;
      /** Từ chối nếu hội thoại đã có nháp mở: nháp AI không được che bản người vừa lưu. */
      onlyIfNoneOpen?: boolean;
    }): Promise<DraftView> {
      await requireAction(db, input.actorId, input.workspaceId, "inbox.reply");
      const text = cleanText(input.text);
      const { creationId } = input;
      if (
        creationId !== undefined &&
        (!UUID.test(creationId) || input.source === "ai")
      )
        throw new ValidationError("Mã tạo nháp không hợp lệ");
      if (!UUID.test(input.conversationId)) throw new NotFoundError();
      const [conv] = await db
        .select({ id: conversations.id })
        .from(conversations)
        .where(
          and(
            eq(conversations.id, input.conversationId),
            eq(conversations.workspaceId, input.workspaceId),
          ),
        );
      if (!conv) throw new NotFoundError();
      const d = await db.transaction(async (tx) => {
        // Mỗi hội thoại chỉ một lệnh tạo nháp tại một lúc. Khoá tư vấn chứ không khoá dòng hội thoại: lệnh ghi tin đến cũng cập
        // nhật dòng đó và hai bên sẽ chờ vòng tròn.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${"drafts:" + conv.id}, 0))`,
        );
        if (input.onlyIfNoneOpen) {
          await assertNoOpenDraft(tx, input.workspaceId, conv.id);
          // Người có thể đã trả lời xong trong lúc mô hình soạn.
          if (await answeredSinceLastIncoming(tx, input.workspaceId, conv.id))
            throw new ConflictError(
              "already_answered",
              "Hội thoại vừa được trả lời",
            );
        }
        if (creationId) {
          // Xét mã trước khi so chữ: người dùng có thể đã gõ thêm sau khi mất phản hồi.
          const [prior] = await tx
            .select({
              draft: drafts,
              text: draftVersions.text,
              versionId: draftVersions.id,
            })
            .from(drafts)
            .innerJoin(
              draftVersions,
              and(
                eq(draftVersions.draftId, drafts.id),
                eq(draftVersions.version, 1),
                eq(draftVersions.source, "human"),
              ),
            )
            .where(
              and(
                eq(drafts.id, creationId),
                eq(drafts.createdBy, input.actorId),
                eq(drafts.workspaceId, input.workspaceId),
                eq(drafts.conversationId, conv.id),
              ),
            );
          if (prior) {
            if (prior.draft.status !== "open")
              throw new ConflictError("draft_closed", "Bản nháp đã đóng");
            if (prior.draft.currentVersion === 1 && prior.text === text) {
              const front = await bringToFront(tx, prior.draft, now());
              if (front) return front;
            }
            // Chỉ sửa khi phiên bản đầu thực sự do lần gửi đầu tạo. Nếu hai lần thử lại
            // đến đảo thứ tự, không có căn cứ để cho lần đến sau ghi đè bản mới hơn.
            if (!input.retry || prior.versionId !== prior.draft.id)
              throw new ConflictError(
                "version_conflict",
                "Nháp đã được lưu với nội dung khác",
              );
            return { retryId: prior.draft.id };
          }
        }
        if (input.source !== "ai") {
          const same = await sameOpenDraft(tx, {
            workspaceId: input.workspaceId,
            conversationId: conv.id,
            actorId: input.actorId,
            text,
          });
          const front = same && (await bringToFront(tx, same, now()));
          if (front) return front;
          // Hai tab lưu cùng chữ có thể cùng nhận nháp của tab đầu. Nếu tab sau mất phản hồi rồi đổi
          // chữ, mã của nó không trỏ tới nháp nào. Giữ nháp đang mở để người dùng đối chiếu.
          if (creationId && input.retry)
            await assertNoOpenDraft(tx, input.workspaceId, conv.id);
        }
        const [row] = await tx
          .insert(drafts)
          .values({
            id: creationId,
            workspaceId: input.workspaceId,
            conversationId: conv.id,
            createdBy: input.actorId,
            updatedAt: now(),
          })
          .onConflictDoNothing({ target: drafts.id })
          .returning();
        // Mã ngoài phạm vi, kể cả khi hai hội thoại tạo cùng lúc: không đọc hay sửa nháp kia.
        if (!row)
          throw new ConflictError(
            "idempotency_conflict",
            "Mã tạo nháp không còn dùng được",
          );
        await tx.insert(draftVersions).values({
          // Lần gửi đầu dùng mã tạo nháp làm mã phiên bản đầu. Lần thử lại đến trước
          // được cấp mã phiên bản riêng, dù vẫn dùng chung mã nháp để chống tạo trùng.
          id: input.retry ? undefined : creationId,
          workspaceId: input.workspaceId,
          draftId: row.id,
          version: 1,
          text,
          source: input.source ?? "human",
          createdBy: input.actorId,
        });
        if (input.source !== "ai") await closeUntouchedAiDrafts(tx, row, now());
        return row;
      });
      if (!("retryId" in d)) return view(d);
      // Chỉ sửa từ phiên bản 1. Dùng lại khoá lạc quan, kiểm tra tin đang gửi và chống lặp của edit.
      return service.edit({
        actorId: input.actorId,
        workspaceId: input.workspaceId,
        draftId: d.retryId,
        baseVersion: 1,
        text,
      });
    },

    /** Sửa nháp: tạo phiên bản `baseVersion + 1`. Xung đột nếu nháp đã sang phiên bản khác hoặc không còn mở. */
    async edit(input: {
      actorId: string;
      workspaceId: string;
      draftId: string;
      baseVersion: number;
      text: string;
      source?: DraftSource;
      /** Khi sửa từ trang hội thoại, ID nháp phải thuộc đúng hội thoại đó. */
      expectedConversationId?: string;
    }): Promise<DraftView> {
      await requireAction(db, input.actorId, input.workspaceId, "inbox.reply");
      const text = cleanText(input.text);
      if (!Number.isInteger(input.baseVersion) || input.baseVersion < 1)
        throw new ValidationError("Phiên bản nền không hợp lệ");
      const current = await load(input.workspaceId, input.draftId);
      if (
        input.expectedConversationId !== undefined &&
        current.conversationId !== input.expectedConversationId
      )
        throw new NotFoundError();
      const d = await db.transaction(async (tx) => {
        // Cập nhật có điều kiện là khoá: chỉ một người thắng khi hai người sửa cùng phiên bản nền.
        const [row] = await tx
          .update(drafts)
          .set({ currentVersion: input.baseVersion + 1, updatedAt: now() })
          .where(
            and(
              eq(drafts.id, current.id),
              eq(drafts.currentVersion, input.baseVersion),
              eq(drafts.status, "open"),
            ),
          )
          .returning();
        if (!row) return null;
        // Bản đã duyệt đang trên đường gửi: sửa lúc này thì khách vẫn nhận bản cũ. Phải huỷ gửi trước.
        const [live] = await tx
          .select({ id: actionLedger.id })
          .from(actionLedger)
          .where(
            and(
              eq(actionLedger.draftId, row.id),
              inArray(actionLedger.state, LIVE_SEND),
            ),
          )
          .limit(1);
        if (live)
          throw new ConflictError(
            "draft_send_pending",
            "Nháp đang được gửi hoặc chưa rõ đã gửi hay chưa",
          );
        await tx.insert(draftVersions).values({
          workspaceId: input.workspaceId,
          draftId: row.id,
          version: row.currentVersion,
          text,
          source: input.source ?? "human",
          createdBy: input.actorId,
        });
        return row;
      });
      if (!d) {
        const fresh = await load(input.workspaceId, input.draftId);
        if (fresh.status !== "open")
          throw new ConflictError("draft_closed", "Bản nháp đã đóng");
        // Bấm lại sau khi phản hồi lần lưu trước bị mất: phiên bản kế tiếp chính là chữ này của người này, coi như đã lưu.
        if (
          fresh.currentVersion === input.baseVersion + 1 &&
          input.source !== "ai"
        ) {
          const [last] = await db
            .select()
            .from(draftVersions)
            .where(
              and(
                eq(draftVersions.draftId, fresh.id),
                eq(draftVersions.version, fresh.currentVersion),
              ),
            );
          if (
            last?.text === text &&
            last.createdBy === input.actorId &&
            last.source === "human"
          ) {
            const front = await bringToFront(db, fresh, now());
            if (front) return view(front);
          }
        }
        throw new ConflictError(
          "version_conflict",
          `Bản nháp đã ở phiên bản ${fresh.currentVersion}; tải lại rồi sửa`,
        );
      }
      return view(d);
    },

    /**
     * Bỏ nháp (không xoá lịch sử). Nháp đã gửi không bỏ được. Cùng giao dịch: huỷ hành động gửi đang `queued` của nháp
     * (chưa gửi gì); nháp có hành động đang gửi dở hoặc chưa rõ kết quả thì TỪ CHỐI — không thể bảo đảm tin chưa đi.
     * Thứ tự huỷ-rồi-kiểm là cố ý: hành động nào bị nhận việc trước khi huỷ đều thấy được ở bước kiểm (ADR-0006).
     */
    async discard(input: {
      actorId: string;
      workspaceId: string;
      draftId: string;
      expectedVersion: number;
      expectedConversationId?: string;
    }): Promise<DraftView> {
      await requireAction(db, input.actorId, input.workspaceId, "inbox.reply");
      const current = await load(input.workspaceId, input.draftId);
      if (
        input.expectedConversationId !== undefined &&
        current.conversationId !== input.expectedConversationId
      )
        throw new NotFoundError();
      if (
        !Number.isSafeInteger(input.expectedVersion) ||
        input.expectedVersion < 1
      )
        throw new ValidationError("Phiên bản nháp không hợp lệ");
      const row = await db.transaction(async (tx) => {
        const [d] = await tx
          .update(drafts)
          .set({ status: "discarded", updatedAt: now() })
          // Không bỏ phiên bản khác với bản người dùng đang nhìn, kể cả khi sửa và bỏ đến đồng thời.
          .where(
            and(
              eq(drafts.id, current.id),
              eq(drafts.workspaceId, input.workspaceId),
              eq(drafts.conversationId, current.conversationId),
              eq(drafts.currentVersion, input.expectedVersion),
              eq(drafts.status, "open"),
            ),
          )
          .returning();
        if (!d) {
          const [latest] = await tx
            .select({ status: drafts.status })
            .from(drafts)
            .where(
              and(
                eq(drafts.id, current.id),
                eq(drafts.workspaceId, input.workspaceId),
              ),
            );
          if (latest?.status === "open")
            throw new ConflictError(
              "version_conflict",
              "Bản nháp đã đổi phiên bản",
            );
          throw new ConflictError("draft_closed", "Bản nháp đã đóng");
        }
        await tx
          .update(actionLedger)
          .set({
            state: "cancelled",
            errorCode: "draft_discarded",
            finishedAt: now(),
          })
          .where(
            and(
              eq(actionLedger.draftId, d.id),
              eq(actionLedger.state, "queued"),
            ),
          );
        const [pending] = await tx
          .select({ id: actionLedger.id })
          .from(actionLedger)
          .where(
            and(
              eq(actionLedger.draftId, d.id),
              inArray(actionLedger.state, PENDING_SEND),
            ),
          )
          .limit(1);
        // Ném trong giao dịch = hoàn tác cả việc bỏ nháp lẫn việc huỷ ở trên.
        if (pending)
          throw new ConflictError(
            "draft_send_pending",
            "Nháp đang được gửi hoặc chưa rõ đã gửi hay chưa",
          );
        return d;
      });
      return view(row);
    },

    async get(input: {
      actorId: string;
      workspaceId: string;
      draftId: string;
    }): Promise<DraftView & { versions: DraftVersionView[] }> {
      await requireAction(db, input.actorId, input.workspaceId, "inbox.read");
      const d = await load(input.workspaceId, input.draftId);
      const versions = await db
        .select({
          version: draftVersions.version,
          text: draftVersions.text,
          source: draftVersions.source,
          createdBy: draftVersions.createdBy,
          createdAt: draftVersions.createdAt,
        })
        .from(draftVersions)
        .where(eq(draftVersions.draftId, d.id))
        .orderBy(asc(draftVersions.version));
      return { ...(await view(d)), versions };
    },

    async listForConversation(input: {
      actorId: string;
      workspaceId: string;
      conversationId: string;
    }): Promise<DraftView[]> {
      await requireAction(db, input.actorId, input.workspaceId, "inbox.read");
      if (!UUID.test(input.conversationId)) throw new NotFoundError();
      const rows = await db
        .select()
        .from(drafts)
        .where(
          and(
            eq(drafts.conversationId, input.conversationId),
            eq(drafts.workspaceId, input.workspaceId),
          ),
        )
        .orderBy(desc(drafts.updatedAt), desc(drafts.id));
      return Promise.all(rows.map(view));
    },
  };
  return service;
}

export type DraftService = ReturnType<typeof createDraftService>;
