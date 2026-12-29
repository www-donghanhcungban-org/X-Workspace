import { closeUntouchedAiDrafts } from "./drafts";
import { requestFingerprintOf, textHashOf } from "./text-hash";
import {
  and,
  arrayOverlaps,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  max,
  ne,
  or,
  sql,
} from "drizzle-orm";

import { requireAction, UUID } from "../auth/access";
import { ConflictError, NotFoundError } from "../auth/errors";
import type { Db } from "../auth/members";
import {
  actionLedger,
  conversations,
  draftVersions,
  drafts,
  messages,
  providerConnections,
  socialAccounts,
  sourceCheckpoints,
  workspaces,
  type ActionState,
} from "../db/schema";
import { getRole } from "../auth/members";
import { can } from "../auth/permissions";
import {
  createReplyContextBuilder,
  REPLY_HISTORY_LIMIT,
  replyCoverage,
} from "../conversations/reply-context";
import { replyTargetFingerprint } from "../conversations/target-fingerprint";
import {
  FeatureDisabledError,
  requireFeature,
} from "../modules/require-feature";
import {
  listMessages,
  parseIsoWithOffset,
  sendMessage,
  supportsConversations,
} from "../providers/actions";
import {
  SendRejectedError,
  UnsupportedError,
  ValidationError,
  type Platform,
  type SocialProvider,
} from "../providers/types";
import type { SecretBox } from "../security/secret-box";
import { evaluateSendPolicy, type BlockReason } from "./policy";

const MAX_KEY = 128;
const SAFE_CODE = /^[A-Za-z0-9_.-]{1,64}$/;
/** Hành động còn hiệu lực (tính vào hạn mức giờ và chặn nháp có hành động thứ hai). */
const LIVE_STATES: ActionState[] = [
  "queued",
  "dispatching",
  "cancel_requested",
  "send_unknown",
  "confirmed",
];

export { textHashOf };

export interface ActionView {
  id: string;
  state: ActionState;
  blockedReason: string | null;
  errorCode: string | null;
  draftId: string | null;
  draftVersion: number;
  providerMessageIds: string[];
  attempts: number;
  createdBy: string;
  createdAt: Date;
  dispatchedAt: Date | null;
  finishedAt: Date | null;
  reconcileResult: string | null;
  /** Mức bằng chứng của một action `confirmed` (AC-RM-16); `null` ở mọi trạng thái khác. */
  evidence: DeliveryEvidence | null;
}

/**
 * Bằng chứng tin đã đi, từ yếu đến mạnh theo nguồn (không có mức "đã giao/đã đọc": hệ thống chưa nhận tín hiệu đó):
 * - `provider_accepted`: phản hồi của lệnh gửi báo nhận, chưa có xác nhận giao/đọc;
 * - `found_in_history`: đối soát thấy đúng một tin đi khớp trong lịch sử hội thoại;
 * - `manual`: người quản trị tự kiểm trên nền tảng rồi xác nhận.
 */
export type DeliveryEvidence =
  "provider_accepted" | "found_in_history" | "manual";

const evidenceOf = (
  r: typeof actionLedger.$inferSelect,
): DeliveryEvidence | null => {
  if (r.state !== "confirmed") return null;
  if (r.resolvedBy) return "manual";
  if (r.reconcileResult === "found") return "found_in_history";
  return "provider_accepted";
};

export const view = (r: typeof actionLedger.$inferSelect): ActionView => ({
  id: r.id,
  state: r.state,
  blockedReason: r.blockedReason,
  errorCode: r.errorCode,
  draftId: r.draftId,
  draftVersion: r.draftVersion,
  providerMessageIds: r.providerMessageIds ?? [],
  attempts: r.attempts,
  createdBy: r.createdBy,
  createdAt: r.createdAt,
  dispatchedAt: r.dispatchedAt,
  finishedAt: r.finishedAt,
  reconcileResult: r.reconcileResult,
  evidence: evidenceOf(r),
});

export type DispatchStatus =
  | "sent"
  | "blocked"
  | "failed"
  | "send_unknown"
  | "skipped"
  | "deferred"
  | "cancelled";

/** Trạng thái "đang gửi dở": tiến trình gửi có thể đã chết ở đây mà không ghi được kết quả. */
const IN_FLIGHT: ActionState[] = ["dispatching", "cancel_requested"];

export interface ActionServiceDeps {
  db: Db;
  box: SecretBox;
  resolveProvider: (
    providerId: string,
    credentials: string,
  ) => SocialProvider | undefined;
  /** Cờ hệ thống `OUTBOUND_LIVE`, đọc mỗi lần để tắt giữa chừng có hiệu lực ngay. */
  live: () => boolean;
  /** Cấu hình module khả dụng của hệ thống (như các service khác); bỏ trống = mặc định của registry. */
  moduleAvailabilityConfig?: string;
  now?: () => Date;
}

/** Mã ngắn an toàn của một lỗi bất kỳ: không bao giờ kèm thông báo gốc (có thể chứa URL, khoá, nội dung). */
function safeCodeOf(e: unknown): string {
  const code = (e as { code?: unknown })?.code;
  return typeof code === "string" && SAFE_CODE.test(code) ? code : "internal";
}

/**
 * Sổ hành động gửi tin (H3, H12, H14). Một cửa duy nhất để gửi: yêu cầu → chính sách bằng mã → xếp hàng (dòng sổ bền, lũy
 * đẳng theo khoá) → nhận việc bằng cập nhật có điều kiện → GỌI nhà cung cấp ĐÚNG MỘT LẦN. Kết quả không chắc là
 * `send_unknown` (T-404), không bao giờ gửi lại mù.
 */
export function createActionService(deps: ActionServiceDeps) {
  const { db, box, resolveProvider, live } = deps;
  const now = deps.now ?? (() => new Date());
  const replyContext = createReplyContextBuilder({
    db,
    moduleAvailabilityConfig: deps.moduleAvailabilityConfig,
  });

  const targetFields = {
    conversationId: conversations.id,
    conversationRef: conversations.externalId,
    participantId: conversations.participantId,
    socialAccountId: conversations.socialAccountId,
    workspaceId: conversations.workspaceId,
    connectionWorkspaceId: providerConnections.workspaceId,
    platform: socialAccounts.platform,
    accountRef: socialAccounts.externalId,
    connectionId: socialAccounts.connectionId,
    provider: providerConnections.provider,
    credentialsEnc: providerConnections.credentialsEnc,
    incomingRevision: conversations.incomingRevision,
  };

  async function target(conversationId: string) {
    const [row] = await db
      .select(targetFields)
      .from(conversations)
      .innerJoin(
        socialAccounts,
        eq(conversations.socialAccountId, socialAccounts.id),
      )
      .innerJoin(
        providerConnections,
        eq(socialAccounts.connectionId, providerConnections.id),
      )
      .where(eq(conversations.id, conversationId));
    return row ?? null;
  }

  async function lastIncomingAt(conversationId: string, q: Db = db) {
    const [r] = await q
      .select({ at: max(messages.sentAt) })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.direction, "incoming"),
        ),
      );
    return r?.at ?? null;
  }

  /**
   * Mốc tin khách đến đã được hệ thống quan sát (đồng hồ CSDL của `messages.created_at`), không phải giờ nền tảng. Tính và
   * ghi trong SQL để giữ micro giây. Chỉ giữ cho khả năng quay lại mã cũ; timestamp không chứng minh thứ tự commit.
   */
  const incomingWatermarkSql = (conversationId: string) =>
    sql<Date | null>`(select max(${messages.createdAt}) from ${messages} where ${messages.conversationId} = ${conversationId} and ${messages.direction} = 'incoming')`;

  async function sentLastHour(workspaceId: string, q: Db = db) {
    const since = new Date(now().getTime() - 3_600_000);
    const [r] = await q
      .select({ n: count() })
      .from(actionLedger)
      .where(
        and(
          eq(actionLedger.workspaceId, workspaceId),
          gt(actionLedger.createdAt, since),
          inArray(actionLedger.state, LIVE_STATES),
        ),
      );
    return r?.n ?? 0;
  }

  async function draftText(
    draftId: string | null,
    version: number,
    q: Db = db,
  ) {
    if (draftId === null) return null;
    const [v] = await q
      .select({ text: draftVersions.text })
      .from(draftVersions)
      .where(
        and(
          eq(draftVersions.draftId, draftId),
          eq(draftVersions.version, version),
        ),
      );
    return v?.text ?? null;
  }

  /** Chuyển trạng thái chỉ khi đang ở một trong `from`: hai tiến trình cùng kết thúc một hành động thì chỉ một thắng. */
  async function finish(
    id: string,
    from: ActionState[],
    to: ActionState,
    extra: Partial<typeof actionLedger.$inferInsert> = {},
    q: Db = db,
  ) {
    const [row] = await q
      .update(actionLedger)
      .set({ state: to, finishedAt: now(), ...extra })
      .where(and(eq(actionLedger.id, id), inArray(actionLedger.state, from)))
      .returning();
    return row ?? null;
  }

  async function draftStatus(draftId: string) {
    const [d] = await db
      .select({ status: drafts.status })
      .from(drafts)
      .where(eq(drafts.id, draftId));
    return d?.status ?? null;
  }

  /**
   * Đóng nháp vừa gửi, cùng nháp AI cũ còn sót ở hội thoại đó. Nháp đã có bản mới hơn bản vừa gửi (sửa ở phiên bản cũ của ứng
   * dụng, khi nháp đang chờ gửi còn sửa được) thì bản đó chuyển sang nháp mới: mỗi nháp chỉ gửi được một lần.
   */
  async function markDraftSent(
    sentAction: { draftId: string | null; draftVersion: number },
    q: Db,
  ) {
    if (sentAction.draftId === null) return;
    const [sent] = await q
      .update(drafts)
      .set({ status: "sent", updatedAt: now() })
      .where(and(eq(drafts.id, sentAction.draftId), eq(drafts.status, "open")))
      .returning();
    if (!sent) return;
    await closeUntouchedAiDrafts(q, sent, now());
    if (sent.currentVersion === sentAction.draftVersion) return;
    const [newer] = await q
      .select()
      .from(draftVersions)
      .where(
        and(
          eq(draftVersions.draftId, sent.id),
          eq(draftVersions.version, sent.currentVersion),
        ),
      );
    if (!newer) return;
    const [carried] = await q
      .insert(drafts)
      .values({
        workspaceId: sent.workspaceId,
        conversationId: sent.conversationId,
        createdBy: sent.createdBy,
        updatedAt: now(),
      })
      .returning();
    await q.insert(draftVersions).values({
      workspaceId: sent.workspaceId,
      draftId: carried!.id,
      version: 1,
      text: newer.text,
      source: newer.source,
      createdBy: newer.createdBy,
    });
  }

  // Xoá workspace/hội thoại có thể xoá nháp rồi cập nhật sổ theo khoá ngoại.
  // Giữ các dòng cha trước khi cập nhật sổ, chỉ trong giao dịch ghi biên nhận.
  async function lockReceiptParents(tx: Db, id: string) {
    await tx
      .select({ id: drafts.id })
      .from(actionLedger)
      .innerJoin(workspaces, eq(workspaces.id, actionLedger.workspaceId))
      .innerJoin(
        conversations,
        eq(conversations.id, actionLedger.conversationId),
      )
      .innerJoin(drafts, eq(drafts.id, actionLedger.draftId))
      .where(eq(actionLedger.id, id))
      .for("key share", { of: [workspaces, conversations, drafts] });
  }

  /**
   * Xác nhận hành động VÀ đóng nháp trong MỘT giao dịch: không bao giờ có hành động `confirmed` mà nháp còn mở (giao diện
   * sẽ hiện lại nút gửi và người có thể gửi trùng). Một trong hai lệnh lỗi thì cả hai rút lại; hành động giữ nguyên trạng
   * thái cũ để đường `send_unknown`/đối soát xử lý tiếp. Trả `null` nếu hành động không còn ở `from` (đã có người kết thúc).
   */
  async function confirmAndClose(
    id: string,
    from: ActionState[],
    extra: Partial<typeof actionLedger.$inferInsert>,
  ) {
    return db.transaction(async (tx) => {
      await lockReceiptParents(tx, id);
      const done = await finish(id, from, "confirmed", extra, tx);
      if (done) await markDraftSent(done, tx);
      return done;
    });
  }

  const api = {
    /**
     * Yêu cầu gửi một phiên bản của nháp: đúng phiên bản người duyệt ĐÃ XEM (`expectedDraftVersion`); nháp đã có bản mới
     * hơn thì xung đột `draft_version_mismatch` và không xếp hàng bản chưa ai xem (RM-01, AC-RM-01). Lũy đẳng theo
     * `idempotencyKey`: cùng khoá và cùng yêu cầu → cùng hành động (kể cả sau khi đã gửi xong); cùng khoá nhưng khác
     * nháp/phiên bản/đích/nội dung là xung đột, ở cả nhánh tìm thấy trước lẫn nhánh thua cuộc đua (AC-RM-10). Kiểm hạn
     * mức giờ và ghi dòng sổ nằm trong một giao dịch có khoá theo workspace nên hai yêu cầu song song không cùng lấy
     * suất cuối (AC-RM-11). Bị chính sách chặn thì VẪN ghi một dòng `blocked` kèm lý do (dấu vết). Chưa gọi nhà cung
     * cấp: việc gửi do `dispatch` làm.
     */
    async requestSend(input: {
      actorId: string;
      workspaceId: string;
      draftId: string;
      /** Phiên bản nháp hiển thị cho người duyệt; server tự đọc phiên bản thật và so, không tin client. */
      expectedDraftVersion: number;
      /**
       * `revision` của ngữ cảnh phản hồi mà người duyệt đã thấy (RM-05), BẮT BUỘC: server dựng lại ngữ cảnh ngay trước
       * khi xếp hàng và lệch → xung đột `context_changed` (khách nhắn thêm hay tin bị đổi sau khi người duyệt mở trang).
       * Thiếu hoặc sai dạng là `ValidationError` — không có đường gửi nào bỏ qua bước này (D-142). Còn một cửa sổ rất hẹp giữa lúc so và lúc ghi dòng sổ:
       * tin đến TRONG khoảng đó không bị bắt (mốc tin đến lấy lúc ghi), chỉ tin đến SAU khi ghi dòng sổ mới bị
       * `dispatch.precheck` bắt (AC-RM-03).
       */
      expectedContextRevision: string;
      idempotencyKey: string;
    }): Promise<ActionView & { created: boolean }> {
      await requireAction(db, input.actorId, input.workspaceId, "inbox.reply");
      if (
        typeof input.idempotencyKey !== "string" ||
        input.idempotencyKey.length === 0 ||
        input.idempotencyKey.length > MAX_KEY
      )
        throw new ValidationError(`Khoá lũy đẳng phải dài 1-${MAX_KEY} ký tự`);
      if (
        !Number.isSafeInteger(input.expectedDraftVersion) ||
        input.expectedDraftVersion < 1
      )
        throw new ValidationError("Thiếu phiên bản nháp người duyệt đã xem");
      if (
        typeof input.expectedContextRevision !== "string" ||
        !/^[0-9a-f]{64}$/.test(input.expectedContextRevision)
      )
        throw new ValidationError(
          "Thiếu mã phiên bản ngữ cảnh người duyệt đã xem",
        );
      if (!UUID.test(input.draftId)) throw new NotFoundError();
      const [draft] = await db
        .select()
        .from(drafts)
        .where(
          and(
            eq(drafts.id, input.draftId),
            eq(drafts.workspaceId, input.workspaceId),
          ),
        );
      if (!draft) throw new NotFoundError();

      // Dấu vân tay của điều người duyệt đã xem: phiên bản đã xem + băm nội dung của đúng phiên bản đó (không phải bản hiện hành).
      const seenText = await draftText(draft.id, input.expectedDraftVersion);
      const fingerprint =
        seenText === null
          ? null
          : requestFingerprintOf({
              draftId: draft.id,
              version: input.expectedDraftVersion,
              conversationId: draft.conversationId,
              textHash: textHashOf(seenText),
            });
      /** Dòng có sẵn cùng khoá là phát lại chỉ khi cùng nháp và cùng yêu cầu; dòng cũ chưa có dấu vân tay so theo nháp. */
      const replayOf = (row: typeof actionLedger.$inferSelect) => {
        if (
          row.draftId !== draft.id ||
          (row.requestFingerprint !== null &&
            row.requestFingerprint !== fingerprint)
        )
          throw new ConflictError(
            "idempotency_conflict",
            "Khoá lũy đẳng đã dùng cho yêu cầu khác",
          );
        return { ...view(row), created: false };
      };
      const byKey = async (q: Db) => {
        const [row] = await q
          .select()
          .from(actionLedger)
          .where(
            and(
              eq(actionLedger.workspaceId, input.workspaceId),
              eq(actionLedger.idempotencyKey, input.idempotencyKey),
            ),
          );
        return row;
      };

      // Phát lại cùng khoá: trả hành động cũ (kể cả nháp đã sang `sent`). Khoá dùng cho yêu cầu khác là xung đột.
      const prior = await byKey(db);
      if (prior) return replayOf(prior);

      if (draft.status !== "open")
        throw new ConflictError("draft_closed", "Bản nháp đã đóng");
      if (draft.currentVersion !== input.expectedDraftVersion)
        throw new ConflictError(
          "draft_version_mismatch",
          "Nháp đã được sửa sau khi bạn xem; hãy xem lại bản mới nhất",
        );
      if (seenText === null || fingerprint === null) throw new NotFoundError();
      const text = seenText;
      const tgt = await target(draft.conversationId);
      if (!tgt) throw new NotFoundError();
      const [w] = await db
        .select({
          on: workspaces.outboundEnabled,
          max: workspaces.outboundMaxPerHour,
        })
        .from(workspaces)
        .where(eq(workspaces.id, input.workspaceId));
      if (!w) throw new NotFoundError();

      // Dựng lại ngữ cảnh người duyệt đáng lẽ đã thấy (ngoài giao dịch, không giữ khoá trong lúc đọc); lệch = có thay đổi
      // họ chưa xem, không xếp hàng.
      const ctx = await replyContext.build({
        actorId: input.actorId,
        workspaceId: input.workspaceId,
        conversationId: tgt.conversationId,
      });
      if (ctx.revision !== input.expectedContextRevision)
        throw new ConflictError(
          "context_changed",
          "Hội thoại đã thay đổi sau khi bạn xem; hãy đọc lại",
        );
      if (ctx.targetFingerprint !== replyTargetFingerprint(tgt))
        throw new ConflictError(
          "context_changed",
          "Đích hội thoại đã thay đổi; hãy xem lại",
        );

      let inserted;
      try {
        // Giao dịch ngắn, KHÔNG gọi mạng: khoá theo workspace rồi mới đếm hạn mức và ghi dòng sổ, nên hạn mức còn một suất
        // thì hai yêu cầu song song chỉ một được xếp hàng (suất thứ hai thấy dòng của yêu cầu đầu và bị chặn `rate_limited`).
        inserted = await db.transaction(async (tx) => {
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${"ledger:" + input.workspaceId}, 0))`,
          );
          // Một yêu cầu cùng khóa có thể đã ghi trong lúc chờ. Dùng lại replayOf sau giao dịch.
          if (await byKey(tx)) return undefined;
          // Khoá nháp rồi đọc lại: lệnh sửa chạy cùng lúc phải thấy hành động này, hoặc ta phải thấy bản sửa.
          const [seen] = await tx
            .select({
              status: drafts.status,
              version: drafts.currentVersion,
            })
            .from(drafts)
            .where(eq(drafts.id, draft.id))
            .for("share");
          if (!seen || seen.status !== "open")
            throw new ConflictError("draft_closed", "Bản nháp đã đóng");
          if (seen.version !== input.expectedDraftVersion)
            throw new ConflictError(
              "draft_version_mismatch",
              "Nháp đã được sửa sau khi bạn xem; hãy xem lại bản mới nhất",
            );
          const [pending] = await tx
            .select({ draftId: actionLedger.draftId })
            .from(actionLedger)
            .where(
              and(
                eq(actionLedger.workspaceId, input.workspaceId),
                or(
                  eq(actionLedger.conversationId, tgt.conversationId),
                  eq(actionLedger.recipientRef, tgt.conversationRef),
                ),
                or(
                  eq(actionLedger.state, "send_unknown"),
                  and(
                    eq(actionLedger.state, "confirmed"),
                    eq(actionLedger.errorCode, "interrupted"),
                  ),
                  eq(actionLedger.errorCode, "confirmed_not_sent"),
                ),
              ),
            )
            .limit(1);
          if (pending)
            throw new ConflictError(
              pending.draftId === draft.id
                ? "idempotency_conflict"
                : "conversation_send_pending",
              "Hội thoại có yêu cầu gửi đang xử lý hoặc chưa rõ kết quả",
            );
          // Tin đến commit trước checkpoint xếp hàng phải làm yêu cầu xung đột.
          // Không khóa hội thoại qua giao dịch khác chưa commit; worker tiếp tục kiểm lại trước gửi.
          const [current] = await tx
            .select({ revision: conversations.incomingRevision })
            .from(conversations)
            .where(eq(conversations.id, tgt.conversationId));
          if (!current || current.revision !== tgt.incomingRevision)
            throw new ConflictError(
              "context_changed",
              "Hội thoại đã thay đổi; hãy xem lại",
            );
          const verdict = evaluateSendPolicy({
            live: live(),
            workspace: { outboundEnabled: w.on, maxPerHour: w.max },
            platform: tgt.platform as Platform,
            lastIncomingAt: await lastIncomingAt(tgt.conversationId, tx),
            text,
            sentLastHour: await sentLastHour(input.workspaceId, tx),
            now: now(),
          });
          const base = {
            contextIncomingWatermark: incomingWatermarkSql(tgt.conversationId),
            // Phiên bản đã đọc cùng đích trước khi dựng ngữ cảnh.
            contextIncomingRevision: tgt.incomingRevision,
            contextTargetFingerprint: ctx.targetFingerprint,
            contextCoverageFingerprint: ctx.coverageFingerprint,
            workspaceId: input.workspaceId,
            draftId: draft.id,
            draftVersion: draft.currentVersion,
            conversationId: tgt.conversationId,
            recipientRef: tgt.conversationRef,
            textHash: textHashOf(text),
            textBytes: Buffer.byteLength(text),
            idempotencyKey: input.idempotencyKey,
            requestFingerprint: fingerprint,
            createdBy: input.actorId,
            // Một đồng hồ cho cả sổ: hạn mức giờ so `created_at` với giờ ứng dụng, không trộn với giờ của CSDL.
            createdAt: now(),
          };
          const [row] = await tx
            .insert(actionLedger)
            .values(
              verdict.ok
                ? { ...base, state: "queued" as const }
                : {
                    ...base,
                    state: "blocked" as const,
                    blockedReason: verdict.reason,
                    finishedAt: now(),
                  },
            )
            .onConflictDoNothing({
              target: [actionLedger.workspaceId, actionLedger.idempotencyKey],
            })
            .returning();
          return row;
        });
      } catch (e) {
        // Chỉ mục duy nhất từng phần: nháp này đã có hành động còn hiệu lực dưới một khoá khác.
        if ((e as { cause?: { code?: string } })?.cause?.code === "23505")
          throw new ConflictError(
            "idempotency_conflict",
            "Nháp này đã có một yêu cầu gửi đang xử lý",
          );
        throw e;
      }
      if (inserted) return { ...view(inserted), created: true };
      // Thua cuộc đua cùng khoá: dòng đã được tạo chỉ là phát lại nếu cùng yêu cầu (cùng kiểm tra như nhánh trên).
      return replayOf((await byKey(db))!);
    },

    /**
     * Nhận một hành động `queued` và gửi ĐÚNG MỘT LẦN (chỉ cho mã server/job). Nhận việc bằng cập nhật có điều kiện nên hai
     * tiến trình song song chỉ một thắng. Mọi kiểm tra chắc chắn-chưa-gửi chạy TRƯỚC khi gọi nhà cung cấp; lỗi sau khi
     * gọi là không chắc → `send_unknown`.
     */
    async dispatch(input: {
      actionId: string;
    }): Promise<{ status: DispatchStatus }> {
      // Cờ hệ thống tắt: giữ nguyên việc đã xếp hàng, không gửi.
      if (!live()) return { status: "deferred" };
      const [candidate] = await db
        .select()
        .from(actionLedger)
        .where(
          and(
            eq(actionLedger.id, input.actionId),
            eq(actionLedger.state, "queued"),
          ),
        );
      if (!candidate) return { status: "skipped" };
      const claim = await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${"ledger:" + candidate.workspaceId}, 0))`,
        );
        if (candidate.conversationId !== null) {
          const [pending] = await tx
            .select({ id: actionLedger.id })
            .from(actionLedger)
            .where(
              and(
                eq(actionLedger.workspaceId, candidate.workspaceId),
                or(
                  eq(actionLedger.conversationId, candidate.conversationId),
                  eq(actionLedger.recipientRef, candidate.recipientRef),
                ),
                ne(actionLedger.id, candidate.id),
                or(
                  inArray(actionLedger.state, [...IN_FLIGHT, "send_unknown"]),
                  and(
                    eq(actionLedger.state, "confirmed"),
                    eq(actionLedger.errorCode, "interrupted"),
                  ),
                  eq(actionLedger.errorCode, "confirmed_not_sent"),
                ),
              ),
            )
            .limit(1);
          if (pending) return { status: "deferred" as const };
        }
        const [row] = await tx
          .update(actionLedger)
          .set({
            state: "dispatching",
            dispatchedAt: now(),
            attempts: sql`${actionLedger.attempts} + 1`,
          })
          .where(
            and(
              eq(actionLedger.id, input.actionId),
              eq(actionLedger.state, "queued"),
            ),
          )
          .returning();
        return row ? { row } : { status: "skipped" as const };
      });
      if (claim.status) return { status: claim.status };
      const a = claim.row;
      const open = IN_FLIGHT;

      // Chỉ worker đã nhận việc biết precheck dừng trước mạng hoặc provider từ chối chắc chắn.
      const notSent = async (
        state: "blocked" | "failed" | "cancelled",
        extra: { errorCode: string | null; blockedReason?: BlockReason },
      ) => {
        const [done] = await db
          .update(actionLedger)
          .set({ state, finishedAt: now(), ...extra })
          .where(
            and(
              eq(actionLedger.id, a.id),
              or(
                inArray(actionLedger.state, open),
                and(
                  eq(actionLedger.state, "send_unknown"),
                  eq(actionLedger.errorCode, "interrupted"),
                ),
              ),
            ),
          )
          .returning({ id: actionLedger.id });
        if (done) return { status: state };
        // Giữ quyết định đã hoàn tất của người dùng.
        await db
          .update(actionLedger)
          .set({ errorCode: null })
          .where(
            and(
              eq(actionLedger.id, a.id),
              eq(actionLedger.state, "confirmed"),
              eq(actionLedger.errorCode, "interrupted"),
            ),
          );
        return { status: "skipped" as const };
      };
      const blocked = (reason: BlockReason) =>
        notSent("blocked", { blockedReason: reason, errorCode: null });
      const failed = (code: string) => notSent("failed", { errorCode: code });
      const cancelled = () =>
        notSent("cancelled", { errorCode: "draft_closed" });

      /** Mọi kiểm tra chắc-chắn-chưa-gửi; trả nơi gửi khi được phép, hoặc kết quả cuối khi không. */
      const precheck = async () => {
        if (a.draftId === null) return failed("draft_missing");
        const st = await draftStatus(a.draftId);
        if (st === null) return failed("draft_missing");
        if (st !== "open") return cancelled();
        const [w] = await db
          .select({
            on: workspaces.outboundEnabled,
            max: workspaces.outboundMaxPerHour,
          })
          .from(workspaces)
          .where(eq(workspaces.id, a.workspaceId));
        if (!w) return failed("workspace_missing");
        const text = await draftText(a.draftId, a.draftVersion);
        if (text === null) return failed("draft_missing");
        // Phiên bản nháp bất biến: băm lệch nghĩa là dữ liệu bị đụng vào — không gửi thứ chưa được duyệt.
        if (textHashOf(text) !== a.textHash) return failed("draft_changed");
        if (a.conversationId === null) return failed("conversation_missing");
        const tgt = await target(a.conversationId);
        if (!tgt) return failed("conversation_missing");
        // AC-RM-08: đích lấy lại từ CSDL phải khớp đích đã chốt lúc yêu cầu (id hội thoại bên nhà cung cấp); lệch thì
        // không gửi sang đích mới lấy được.
        if (
          tgt.conversationRef !== a.recipientRef ||
          a.contextTargetFingerprint === null ||
          replyTargetFingerprint(tgt) !== a.contextTargetFingerprint
        )
          return failed("target_changed");
        // AC-RM-07: quyền của người yêu cầu được kiểm lại ngay trước khi gửi; bị thu hồi (rời workspace, đổi vai) sau
        // khi xếp hàng thì chặn tác động chưa phát sinh, không dùng quyền cũ.
        if (!can(await getRole(db, a.workspaceId, a.createdBy), "inbox.reply"))
          return failed("permission_revoked");
        // AC-RM-03: khách nhắn thêm sau khi người duyệt bấm gửi → nháp đã cũ; không gửi, buộc xem lại tin mới (ADR-0006).
        // Action cũ thiếu phiên bản không chứng minh được người duyệt đã thấy tin: yêu cầu xem lại.
        if (
          a.contextIncomingRevision === null ||
          tgt.incomingRevision !== a.contextIncomingRevision
        )
          return failed("context_changed");
        // AC-RM-07: module hộp thư có thể đã bị tắt sau khi xếp hàng; kiểm từ CSDL ngay trước tác động ra ngoài.
        try {
          await requireFeature(db, {
            workspaceId: a.workspaceId,
            id: "core.inbox",
            availabilityConfig: deps.moduleAvailabilityConfig,
          });
        } catch (e) {
          if (e instanceof FeatureDisabledError)
            return failed("module_disabled");
          throw e;
        }
        // AC-RM-05/08: hội thoại và kết nối nhà cung cấp (nơi giữ khoá) phải cùng workspace với action.
        if (
          tgt.workspaceId !== a.workspaceId ||
          tgt.connectionWorkspaceId !== a.workspaceId
        )
          return failed("target_changed");
        // Coverage có thể đổi mà không ghi tin đến (ví dụ backfill mới có gap hoặc sync lỗi).
        // Dòng cũ thiếu dấu không chứng minh được điều người dùng đã duyệt.
        if (a.contextCoverageFingerprint === null)
          return failed("context_changed");
        // Kiểm lại chính sách lúc gửi (cờ workspace có thể đã tắt, cửa sổ có thể đã đóng). Hạn mức đã tính lúc xếp hàng.
        const verdict = evaluateSendPolicy({
          live: live(),
          workspace: {
            outboundEnabled: w.on,
            maxPerHour: Number.MAX_SAFE_INTEGER,
          },
          platform: tgt.platform as Platform,
          lastIncomingAt: await lastIncomingAt(tgt.conversationId),
          text,
          sentLastHour: 0,
          now: now(),
        });
        if (!verdict.ok) return blocked(verdict.reason);

        let provider: SocialProvider | undefined;
        try {
          provider = resolveProvider(
            tgt.provider,
            box.decrypt(tgt.credentialsEnc),
          );
        } catch {
          return failed("credentials_unreadable");
        }
        if (!provider) return failed("provider_unavailable");
        // Cùng một ảnh chụp CSDL cho nháp, đích và tin đến ở lần đọc cuối.
        // Không giữ khóa qua mạng. Thay đổi sau mốc này không thu hồi được yêu cầu đã đi.
        const [current] = await db
          .select({
            ...targetFields,
            draftStatus: drafts.status,
            participantName: conversations.participantName,
            accountName: socialAccounts.displayName,
            backfillCursor: conversations.backfillCursor,
            syncedThrough: conversations.syncedThrough,
            lastMessageAt: conversations.lastMessageAt,
            syncFailures: sourceCheckpoints.consecutiveFailures,
            // Chỉ cần biết có tin thứ 101 trong đúng phạm vi lịch sử, không tải nội dung tin.
            truncated: sql<boolean>`exists (
              select 1 from ${messages}
              where ${messages.conversationId} = ${conversations.id}
                and ${messages.workspaceId} = ${conversations.workspaceId}
                and ${messages.socialAccountId} = ${conversations.socialAccountId}
              offset ${REPLY_HISTORY_LIMIT}
            )`,
          })
          .from(drafts)
          .innerJoin(conversations, eq(drafts.conversationId, conversations.id))
          .innerJoin(
            socialAccounts,
            eq(conversations.socialAccountId, socialAccounts.id),
          )
          .innerJoin(
            providerConnections,
            eq(socialAccounts.connectionId, providerConnections.id),
          )
          .leftJoin(
            sourceCheckpoints,
            and(
              eq(sourceCheckpoints.workspaceId, conversations.workspaceId),
              eq(
                sourceCheckpoints.socialAccountId,
                conversations.socialAccountId,
              ),
            ),
          )
          .where(
            and(
              eq(drafts.id, a.draftId),
              eq(drafts.workspaceId, a.workspaceId),
            ),
          );
        if (!current || current.draftStatus !== "open") return cancelled();
        if (
          current.connectionWorkspaceId !== a.workspaceId ||
          current.credentialsEnc !== tgt.credentialsEnc ||
          replyTargetFingerprint(current) !== a.contextTargetFingerprint
        )
          return failed("target_changed");
        if (
          current.incomingRevision !== a.contextIncomingRevision ||
          replyCoverage(current).fingerprint !== a.contextCoverageFingerprint
        )
          return failed("context_changed");
        return { provider, tgt, text };
      };

      let ready: Awaited<ReturnType<typeof precheck>>;
      try {
        ready = await precheck();
      } catch {
        // Lỗi (CSDL chập chờn…) TRƯỚC khi gọi nhà cung cấp: tin chắc chắn chưa đi → failed, không để kẹt `dispatching`.
        // Ghi `failed` cũng lỗi thì ném lên; dòng kẹt sẽ được `recoverStuck` gỡ thành send_unknown.
        return failed("precheck_failed");
      }
      if ("status" in ready) return ready;
      const { provider, tgt, text } = ready;

      // ---- Từ đây mọi lỗi KHÔNG CHẮC (tin có thể đã đi) trừ khi nhà cung cấp từ chối chắc chắn. ----
      // Mã tin nhà cung cấp đã trả: giữ lại để KHÔNG vứt bằng chứng "đã nhận" nếu bước ghi kết quả lỗi.
      let acked: string[] | null = null;
      try {
        const r = await sendMessage(provider, {
          platform: tgt.platform as Platform,
          accountId: tgt.accountRef,
          conversationId: tgt.conversationRef,
          text,
        });
        acked = r.messageIds;
        const confirm = { providerMessageIds: r.messageIds, errorCode: null };
        if (!(await confirmAndClose(a.id, open, confirm))) {
          // Đua với `recoverStuck`: dòng đã bị gỡ sang `send_unknown` trong lúc đang gửi. Giữ nguyên `send_unknown` (đối
          // soát/người quyết xác nhận sau, không đè trạng thái đã gỡ) nhưng nhà cung cấp VỪA nhận tin, nên ghi mã tin và
          // ĐÓNG nháp cùng lúc: nháp còn mở sẽ cho gửi trùng nếu người chọn "chưa gửi".
          const state = await db.transaction(async (tx) => {
            await lockReceiptParents(tx, a.id);
            // Giữ cả mã lịch sử cũ lẫn mã trả muộn. Không thay quyết định xác nhận của người.
            const [updated] = await tx
              .update(actionLedger)
              .set({
                providerMessageIds: sql`array(select receipt from unnest(
                ${actionLedger.providerMessageIds} || ${sql.param(r.messageIds, actionLedger.providerMessageIds)}::text[]
              ) with ordinality as receipts(receipt, pos) group by receipt order by min(pos))`,
                errorCode: null,
              })
              .where(
                and(
                  eq(actionLedger.id, a.id),
                  or(
                    eq(actionLedger.state, "send_unknown"),
                    and(
                      eq(actionLedger.state, "confirmed"),
                      eq(actionLedger.errorCode, "interrupted"),
                    ),
                  ),
                ),
              )
              .returning({ state: actionLedger.state });
            if (updated) await markDraftSent(a, tx);
            return updated?.state;
          });
          // Chỉ tính đã gửi khi dòng vừa ghi thực sự được xác nhận.
          if (!state) return { status: "skipped" };
          if (state === "send_unknown") return { status: "send_unknown" };
        }
        return { status: "sent" };
      } catch (e) {
        // Lỗi của wrapper TRƯỚC khi chạm mạng: chắc chắn chưa gửi.
        if (acked === null) {
          if (e instanceof ValidationError) return failed("validation");
          if (e instanceof UnsupportedError) return failed(e.code);
          if (e instanceof SendRejectedError)
            return e.reason === "window_closed"
              ? blocked("window_closed")
              : failed(safeCodeOf(e));
        }
        // Hết giờ, mất kết nối, 5xx, phản hồi đọc không được, lỗi lạ: KHÔNG gửi lại.
        // Nếu nhà cung cấp ĐÃ trả mã tin (lỗi nằm ở bước ghi kết quả), giữ mã để đối soát/người quyết biết tin đã được nhận.
        await finish(
          a.id,
          open,
          "send_unknown",
          acked
            ? { errorCode: "confirm_write_failed", providerMessageIds: acked }
            : { errorCode: safeCodeOf(e) },
        );
        return { status: "send_unknown" };
      }
    },

    /**
     * Đối soát một hành động `send_unknown` bằng cách ĐỌC LẠI tin gửi đi của hội thoại: có tin ĐI cùng băm nội dung, gửi
     * không sớm hơn lúc ta bắt đầu gửi (trừ độ lệch đồng hồ) thì xác nhận `confirmed`. Không thấy thì GIỮ `send_unknown` kèm
     * kết quả `not_found` — không có gì chứng minh là chưa gửi. KHÔNG BAO GIỜ gọi `sendMessage`.
     */
    async reconcile(input: {
      actionId: string;
    }): Promise<{ status: "confirmed" | "not_found" | "error" | "skipped" }> {
      const [a] = await db
        .select()
        .from(actionLedger)
        .where(
          and(
            eq(actionLedger.id, input.actionId),
            eq(actionLedger.state, "send_unknown"),
          ),
        );
      if (!a) return { status: "skipped" };
      // Phản hồi muộn hoặc người dùng có thể kết thúc hành động trong lúc đọc lịch sử.
      // Chỉ đếm kết quả đối soát nếu chính lượt này ghi được vào sổ.
      const record = async (
        result: "error" | "ambiguous" | "not_found" | "incomplete",
      ) => {
        const [updated] = await db
          .update(actionLedger)
          .set({ reconciledAt: now(), reconcileResult: result })
          .where(
            and(
              eq(actionLedger.id, a.id),
              eq(actionLedger.state, "send_unknown"),
            ),
          )
          .returning({ id: actionLedger.id });
        if (!updated) return { status: "skipped" } as const;
        return { status: result === "error" ? "error" : "not_found" } as const;
      };
      if (a.conversationId === null || a.dispatchedAt === null) {
        return record("error");
      }
      const tgt = await target(a.conversationId);
      let provider: SocialProvider | undefined;
      try {
        provider = tgt
          ? resolveProvider(tgt.provider, box.decrypt(tgt.credentialsEnc))
          : undefined;
      } catch {
        provider = undefined;
      }
      if (
        !tgt ||
        !provider ||
        !supportsConversations(provider, tgt.platform as Platform)
      ) {
        return record("error");
      }
      // Tin gửi đi do ta gửi nằm sau lúc bắt đầu gửi; trừ 60 giây cho lệch đồng hồ giữa hai bên.
      const threshold = a.dispatchedAt.getTime() - 60_000;
      try {
        let cursor: string | undefined;
        const matches: (string | undefined)[] = [];
        // AC-RM-15: chỉ khi quét tới mốc thời gian gửi (hoặc hết danh sách) thì "không thấy" mới có nghĩa là đã xem đủ.
        // Hết số trang cho phép mà còn trang sau = dữ liệu nguồn còn thiếu → `incomplete`, không nói như đã quét đủ.
        let scannedToBoundary = false;
        for (let page = 0; page < 3; page++) {
          const res = await listMessages(provider, {
            platform: tgt.platform as Platform,
            accountId: tgt.accountRef,
            conversationId: tgt.conversationRef,
            cursor,
          });
          let older = false;
          for (const m of res.items) {
            const ms = parseIsoWithOffset(m.sentAt);
            if (ms === undefined) continue;
            if (ms < threshold) {
              older = true; // mới nhất trước: từ đây trở đi đều cũ hơn lúc gửi
              continue;
            }
            if (
              m.direction === "outgoing" &&
              textHashOf(m.text) === a.textHash
            ) {
              matches.push(m.id);
            }
          }
          if (older || res.nextCursor === null) {
            scannedToBoundary = true;
            break;
          }
          cursor = res.nextCursor;
        }
        // AC-RM-14: chỉ văn bản giống nhau chưa phải biên nhận. Nếu có nhiều tin khớp (tin thủ công cùng chữ, hoặc gửi
        // lặp), hoặc tin khớp đã gắn với một action khác, thì không biết tin nào là của action này → giữ send_unknown
        // để người quyết định, KHÔNG tự xác nhận.
        const claimed = new Set<string>();
        const ids = matches.filter((x): x is string => !!x);
        if (ids.length > 0) {
          const others = await db
            .select({ ids: actionLedger.providerMessageIds })
            .from(actionLedger)
            .where(
              and(
                eq(actionLedger.workspaceId, a.workspaceId),
                ne(actionLedger.id, a.id),
                arrayOverlaps(actionLedger.providerMessageIds, ids),
              ),
            );
          for (const o of others) for (const x of o.ids ?? []) claimed.add(x);
        }
        const free = matches.filter((x) => !(x && claimed.has(x)));
        if (matches.length > 1 || (matches.length === 1 && free.length === 0)) {
          return await record("ambiguous");
        }
        if (matches.length === 1) {
          const m = matches[0];
          const done = await confirmAndClose(a.id, ["send_unknown"], {
            providerMessageIds: m ? [m] : [],
            reconcileResult: "found",
            reconciledAt: now(),
          });
          return { status: done ? "confirmed" : "skipped" };
        }
        // Không có tin khớp: chỉ ghi `not_found` khi đã quét đủ tới mốc; còn thiếu dữ liệu thì `incomplete`. Cả hai đều
        // GIỮ send_unknown — thiếu bằng chứng không phải bằng chứng "chưa gửi", nên không bao giờ mở đường gửi lại.
        return await record(scannedToBoundary ? "not_found" : "incomplete");
      } catch {
        // Không đọc được: không kết luận gì; giữ send_unknown và thử lại lượt sau. Không ghi nội dung lỗi.
        return record("error");
      }
    },

    /**
     * Admin/owner có thể ghi nhận đã gửi. Không mở khoá cho `not_sent`: executor hoặc nhà cung cấp vẫn có thể gửi muộn.
     */
    async resolveUnknown(input: {
      actorId: string;
      workspaceId: string;
      actionId: string;
      outcome: "sent" | "not_sent";
    }): Promise<ActionView> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "actions.resolve",
      );
      if (input.outcome !== "sent" && input.outcome !== "not_sent")
        throw new ValidationError("Kết quả phải là sent hoặc not_sent");
      if (!UUID.test(input.actionId)) throw new NotFoundError();
      const [a] = await db
        .select()
        .from(actionLedger)
        .where(
          and(
            eq(actionLedger.id, input.actionId),
            eq(actionLedger.workspaceId, input.workspaceId),
          ),
        );
      if (!a) throw new NotFoundError();
      if (a.state !== "send_unknown")
        throw new ConflictError(
          "action_not_unknown",
          "Hành động không ở trạng thái chưa rõ kết quả",
        );
      if (input.outcome === "not_sent")
        throw new ConflictError(
          "unknown_not_sent_unproven",
          "Chưa thể xác nhận an toàn để gửi lại; yêu cầu trước vẫn có thể hoàn tất muộn.",
        );
      const done = await confirmAndClose(a.id, ["send_unknown"], {
        resolvedBy: input.actorId,
      });
      if (!done)
        throw new ConflictError(
          "action_not_unknown",
          "Hành động không ở trạng thái chưa rõ kết quả",
        );
      return view(done);
    },

    /**
     * Huỷ: `queued` → `cancelled` (chưa gửi gì); `dispatching` → `cancel_requested` (không rút lại được việc đang gửi; kết
     * quả thật vẫn được ghi). Đã xong hoặc đang `send_unknown` thì không huỷ. Người tạo hoặc admin/owner.
     */
    async cancel(input: {
      actorId: string;
      workspaceId: string;
      actionId: string;
    }): Promise<ActionView> {
      await requireAction(db, input.actorId, input.workspaceId, "inbox.reply");
      if (!UUID.test(input.actionId)) throw new NotFoundError();
      const [a] = await db
        .select()
        .from(actionLedger)
        .where(
          and(
            eq(actionLedger.id, input.actionId),
            eq(actionLedger.workspaceId, input.workspaceId),
          ),
        );
      if (!a) throw new NotFoundError();
      if (
        a.createdBy !== input.actorId &&
        !can(
          await getRole(db, input.workspaceId, input.actorId),
          "actions.resolve",
        )
      )
        throw new ConflictError(
          "action_not_cancellable",
          "Chỉ người tạo hoặc admin được huỷ",
        );
      const cancelled = await finish(a.id, ["queued"], "cancelled");
      if (cancelled) return view(cancelled);
      const [requested] = await db
        .update(actionLedger)
        .set({ state: "cancel_requested" })
        .where(
          and(eq(actionLedger.id, a.id), eq(actionLedger.state, "dispatching")),
        )
        .returning();
      if (requested) return view(requested);
      throw new ConflictError(
        "action_not_cancellable",
        "Hành động không còn huỷ được",
      );
    },

    /** Việc nền: nhận và gửi các hành động `queued` cũ nhất. Trả số lượng theo kết quả. */
    async dispatchDue(input: {
      limit: number;
    }): Promise<Record<DispatchStatus, number>> {
      const out: Record<DispatchStatus, number> = {
        sent: 0,
        blocked: 0,
        failed: 0,
        send_unknown: 0,
        skipped: 0,
        deferred: 0,
        cancelled: 0,
      };
      if (!live()) return out;
      const due = await db
        .select({ id: actionLedger.id })
        .from(actionLedger)
        .where(
          and(
            eq(actionLedger.state, "queued"),
            // Không để các việc đang chờ hội thoại chiếm hết giới hạn lô và làm đói hội thoại khác.
            sql`not exists (
            select 1 from action_ledger as pending
            where pending.workspace_id = ${actionLedger.workspaceId}
              and (pending.conversation_id = ${actionLedger.conversationId}
                or pending.recipient_ref = ${actionLedger.recipientRef})
              and pending.id <> ${actionLedger.id}
              and (pending.state in ('dispatching', 'cancel_requested', 'send_unknown')
                or (pending.state = 'confirmed' and pending.error_code = 'interrupted')
                or pending.error_code = 'confirmed_not_sent')
          )`,
          ),
        )
        .orderBy(asc(actionLedger.createdAt), asc(actionLedger.id))
        .limit(input.limit);
      for (const r of due)
        out[(await api.dispatch({ actionId: r.id })).status]++;
      return out;
    },

    /**
     * Việc nền: đối soát các `send_unknown` đủ tuổi (`minAgeMs` kể từ lúc gửi/lần đối soát trước, để nhà cung cấp kịp ghi tin)
     * và chưa quá `maxAgeMs`; quá hạn thì để người quyết (`resolveUnknown`).
     */
    async reconcileDue(input: {
      limit: number;
      minAgeMs: number;
      maxAgeMs: number;
    }): Promise<
      Record<"confirmed" | "not_found" | "error" | "skipped", number>
    > {
      const out = { confirmed: 0, not_found: 0, error: 0, skipped: 0 };
      const t = now().getTime();
      const due = await db
        .select({ id: actionLedger.id })
        .from(actionLedger)
        .where(
          and(
            eq(actionLedger.state, "send_unknown"),
            lte(actionLedger.dispatchedAt, new Date(t - input.minAgeMs)),
            gte(actionLedger.dispatchedAt, new Date(t - input.maxAgeMs)),
            or(
              isNull(actionLedger.reconciledAt),
              lte(actionLedger.reconciledAt, new Date(t - input.minAgeMs)),
            ),
          ),
        )
        .orderBy(asc(actionLedger.dispatchedAt))
        .limit(input.limit);
      for (const r of due)
        out[(await api.reconcile({ actionId: r.id })).status]++;
      return out;
    },

    /**
     * Việc nền: hành động kẹt `dispatching`/`cancel_requested` quá `olderThanMs` kể từ lúc nhận việc (tiến trình chết quanh
     * lúc gửi, hoặc CSDL lỗi khi ghi kết quả) → `send_unknown` (`interrupted`) để đối soát/người quyết. KHÔNG BAO GIỜ đưa về
     * `queued` và không gửi lại: tin có thể đã đi. Theo khuôn `posts.recoverStuck`.
     */
    async recoverStuck({
      olderThanMs,
    }: {
      olderThanMs: number;
    }): Promise<number> {
      const cutoff = new Date(now().getTime() - olderThanMs);
      const rows = await db
        .update(actionLedger)
        .set({
          state: "send_unknown",
          errorCode: "interrupted",
          finishedAt: now(),
        })
        .where(
          and(
            inArray(actionLedger.state, IN_FLIGHT),
            lte(actionLedger.dispatchedAt, cutoff),
          ),
        )
        .returning({ id: actionLedger.id });
      return rows.length;
    },

    async get(input: {
      actorId: string;
      workspaceId: string;
      actionId: string;
    }): Promise<ActionView> {
      await requireAction(db, input.actorId, input.workspaceId, "inbox.read");
      if (!UUID.test(input.actionId)) throw new NotFoundError();
      const [row] = await db
        .select()
        .from(actionLedger)
        .where(
          and(
            eq(actionLedger.id, input.actionId),
            eq(actionLedger.workspaceId, input.workspaceId),
          ),
        );
      if (!row) throw new NotFoundError();
      return view(row);
    },

    async list(input: {
      actorId: string;
      workspaceId: string;
      state?: ActionState;
      limit?: number;
    }): Promise<ActionView[]> {
      await requireAction(db, input.actorId, input.workspaceId, "inbox.read");
      const limit = Math.min(
        Math.max(Math.trunc(input.limit ?? 50) || 1, 1),
        100,
      );
      const rows = await db
        .select()
        .from(actionLedger)
        .where(
          and(
            eq(actionLedger.workspaceId, input.workspaceId),
            input.state ? eq(actionLedger.state, input.state) : undefined,
          ),
        )
        .orderBy(desc(actionLedger.createdAt), asc(actionLedger.id))
        .limit(limit);
      return rows.map(view);
    },
  };
  return api;
}

export type ActionService = ReturnType<typeof createActionService>;
