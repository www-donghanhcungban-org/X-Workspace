import { and, desc, eq } from "drizzle-orm";

import { rowsFingerprintOf } from "../actions/text-hash";
import { requireAction, UUID } from "../auth/access";
import { NotFoundError } from "../auth/errors";
import type { Db } from "../auth/members";
import {
  conversations,
  messages,
  providerConnections,
  socialAccounts,
  sourceCheckpoints,
} from "../db/schema";
import type { EvidenceService } from "../evidence/service";
import { IntegrityError } from "../evidence/service";
import {
  FeatureDisabledError,
  requireFeature,
} from "../modules/require-feature";
import {
  loadReplySources,
  readSourceText,
  type ReplySource,
} from "./reply-sources";
import { replyTargetFingerprint } from "./target-fingerprint";

/**
 * Lý do phải có người xem trước khi dựa vào ngữ cảnh (working.md §3.3: "khi thiếu hoặc thay đổi").
 *  - `no_pending_incoming`: tin cuối là của mình hoặc chưa có tin nào của khách → không biết đang trả lời yêu cầu nào.
 *  - `unread_attachment`: tin khách chưa được trả lời có tệp đính kèm mà hệ thống chưa đọc (AC-RM-19).
 *  - `history_incomplete`: thiếu lịch sử (cắt theo trần, còn lịch sử cũ chưa lấy, hoặc chưa đồng bộ tới tin mới nhất).
 *  - `sync_failing`: đồng bộ tài khoản đang lỗi liên tiếp, tin mới có thể chưa về.
 *  - `source_outdated`: nguồn được phép nói với khách đã có bản mới chưa ai cho phép; bản cũ không được dùng nữa.
 *  - `source_unreadable`: không đọc được (hoặc sai băm) nội dung một nguồn; nguồn đó không được đưa cho mô hình.
 */
export const NEEDS_HUMAN = [
  "no_pending_incoming",
  "unread_attachment",
  "history_incomplete",
  "sync_failing",
  "source_outdated",
  "source_unreadable",
] as const;
export type NeedsHuman = (typeof NEEDS_HUMAN)[number];

/** Chữ hiển thị cho người duyệt: nói rõ hệ thống KHÔNG biết gì, không giả vờ đã đủ ngữ cảnh. */
export const NEEDS_HUMAN_LABEL: Record<NeedsHuman, string> = {
  no_pending_incoming:
    "Không có tin khách nào đang chờ trả lời (tin cuối là của bạn hoặc hội thoại chưa có tin).",
  unread_attachment:
    "Tin khách chưa trả lời có tệp đính kèm mà hệ thống chưa đọc; hãy xem trực tiếp trên nền tảng.",
  history_incomplete:
    "Lịch sử hội thoại chưa đầy đủ (còn phần cũ chưa lấy, hoặc chưa đồng bộ tới tin mới nhất).",
  sync_failing:
    "Đồng bộ tài khoản này đang lỗi, tin mới có thể chưa về; kiểm tra trên nền tảng trước khi trả lời.",
  source_outdated:
    "Một nguồn trả lời khách đã có bản mới hơn chưa được cho phép dùng; bản cũ không còn được dùng.",
  source_unreadable:
    "Không đọc được nội dung một nguồn trả lời khách; hãy kiểm tra chính sách trước khi trả lời.",
};

export interface ReplyContextMessage {
  id: string;
  direction: "incoming" | "outgoing";
  author: string;
  text: string;
  attachmentType: string | null;
  sentAt: Date;
}

export interface ReplyContext {
  /**
   * Đích, do server đọc từ CSDL và khoá cùng ngữ cảnh (§3.3 "Đích"): không lấy từ tên hiển thị hay dữ liệu client.
   */
  target: {
    workspaceId: string;
    socialAccountId: string;
    connectionId: string;
    platform: string;
    conversationId: string;
    participantId: string;
    participantName: string;
    accountName: string;
  };
  /**
   * Chỉ tin của CHÍNH hội thoại đích, xếp cũ → mới. Không bao giờ có tin của hội thoại khác dù cùng workspace, cùng
   * tên khách hay người đọc có quyền đọc cả hai (§3.4: audience).
   */
  history: ReplyContextMessage[];
  /**
   * Nguồn ngoài hội thoại đã được quản trị viên cho phép nói với khách, đúng phiên bản đang hiệu lực. Nguồn nội bộ hoặc không
   * rõ audience không bao giờ có ở đây (`reply-sources.ts`). `text` null nếu bộ dựng không được cấp kho nội dung.
   */
  sources: ReplySource[];
  /** Id các tin khách đến chưa được trả lời (chuỗi tin đến liên tiếp ở cuối), cũ → mới. */
  replyTo: string[];
  latestOutboundId: string | null;
  coverage: {
    truncated: boolean;
    olderHistoryMissing: boolean;
    syncedThrough: Date | null;
    lastMessageAt: Date | null;
    syncFailures: number;
  };
  needsHuman: NeedsHuman[];
  /** Dấu danh tính đích do server dựng để kiểm lại trước tác động. */
  targetFingerprint: string;
  /** Dấu trạng thái bao phủ và tên hiển thị tại thời điểm duyệt. */
  coverageFingerprint: string;
  /**
   * Dấu vân tay lịch sử hiển thị, phiên bản tin đến và phiên bản nguồn: cả tin đến cũ được đồng bộ ngoài trần lịch sử cũng làm
   * đổi dấu; cho phép, thu hồi, thay hoặc xoá một nguồn cũng vậy.
   */
  revision: string;
}

export const REPLY_HISTORY_LIMIT = 100;
const MAX_LIMIT = 200;

/** Cùng cách mã hóa khi hiển thị, xếp hàng và kiểm lần cuối. Không lưu tên hoặc con trỏ vào sổ. */
export function replyCoverage(input: {
  truncated: boolean;
  backfillCursor: string | null;
  syncedThrough: Date | null;
  lastMessageAt: Date | null;
  syncFailures: number | null;
  participantName: string;
  accountName: string;
}) {
  const fields = [
    input.truncated,
    input.backfillCursor,
    input.syncedThrough?.toISOString() ?? null,
    input.lastMessageAt?.toISOString() ?? null,
    input.syncFailures ?? 0,
    input.participantName,
    input.accountName,
  ];
  return {
    fields,
    fingerprint: rowsFingerprintOf([["coverage-v1", ...fields]]),
  };
}

export function createReplyContextBuilder({
  db,
  evidence,
  moduleAvailabilityConfig,
}: {
  db: Db;
  /** Có thì đọc nội dung nguồn. Không có thì chỉ có phiên bản; `revision` như nhau ở cả hai trường hợp. */
  evidence?: Pick<EvidenceService, "getContent">;
  moduleAvailabilityConfig?: string;
}) {
  return {
    /**
     * Dựng ngữ cảnh phản hồi cho một hội thoại. Không gọi mô hình, không gọi nhà cung cấp. Quyền đọc hộp thư và module
     * `core.inbox` được kiểm; id lạ hoặc hội thoại thuộc workspace khác là NotFound.
     */
    async build(input: {
      actorId: string;
      workspaceId: string;
      conversationId: string;
      limit?: number;
    }): Promise<ReplyContext> {
      await requireAction(db, input.actorId, input.workspaceId, "inbox.read");
      await requireFeature(db, {
        workspaceId: input.workspaceId,
        id: "core.inbox",
        availabilityConfig: moduleAvailabilityConfig,
      });
      if (!UUID.test(input.conversationId)) throw new NotFoundError();

      const [conv] = await db
        .select({
          id: conversations.id,
          conversationRef: conversations.externalId,
          participantId: conversations.participantId,
          participantName: conversations.participantName,
          socialAccountId: conversations.socialAccountId,
          lastMessageAt: conversations.lastMessageAt,
          syncedThrough: conversations.syncedThrough,
          backfillCursor: conversations.backfillCursor,
          incomingRevision: conversations.incomingRevision,
          platform: socialAccounts.platform,
          accountRef: socialAccounts.externalId,
          accountName: socialAccounts.displayName,
          connectionId: socialAccounts.connectionId,
          provider: providerConnections.provider,
        })
        .from(conversations)
        .innerJoin(
          socialAccounts,
          eq(conversations.socialAccountId, socialAccounts.id),
        )
        .innerJoin(
          providerConnections,
          eq(socialAccounts.connectionId, providerConnections.id),
        )
        .where(
          and(
            eq(conversations.id, input.conversationId),
            eq(conversations.workspaceId, input.workspaceId),
            // Hội thoại và kết nối phải cùng workspace với người gọi (không tin một phía).
            eq(providerConnections.workspaceId, input.workspaceId),
          ),
        );
      if (!conv) throw new NotFoundError();

      const limit = Math.min(
        Math.max(Math.trunc(input.limit ?? REPLY_HISTORY_LIMIT) || 1, 1),
        MAX_LIMIT,
      );
      const rows = await db
        .select({
          id: messages.id,
          direction: messages.direction,
          author: messages.author,
          text: messages.text,
          attachmentType: messages.attachmentType,
          sentAt: messages.sentAt,
        })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, conv.id),
            eq(messages.workspaceId, input.workspaceId),
            eq(messages.socialAccountId, conv.socialAccountId),
          ),
        )
        .orderBy(desc(messages.sentAt), desc(messages.id))
        .limit(limit + 1);
      const truncated = rows.length > limit;
      const history: ReplyContextMessage[] = rows
        .slice(0, limit)
        .reverse()
        .map((m) => ({ ...m }));

      const [checkpoint] = await db
        .select({ failures: sourceCheckpoints.consecutiveFailures })
        .from(sourceCheckpoints)
        .where(
          and(
            eq(sourceCheckpoints.workspaceId, input.workspaceId),
            eq(sourceCheckpoints.socialAccountId, conv.socialAccountId),
          ),
        );
      const syncFailures = checkpoint?.failures ?? 0;

      // Chuỗi tin đến liên tiếp ở cuối = những gì khách đang chờ trả lời.
      const replyTo: ReplyContextMessage[] = [];
      for (let i = history.length - 1; i >= 0; i--) {
        const m = history[i]!;
        if (m.direction !== "incoming") break;
        replyTo.unshift(m);
      }
      const latestOutbound = [...history]
        .reverse()
        .find((m) => m.direction === "outgoing");

      const syncedBehind =
        conv.lastMessageAt !== null &&
        (conv.syncedThrough === null ||
          conv.syncedThrough.getTime() < conv.lastMessageAt.getTime());
      const olderHistoryMissing = conv.backfillCursor !== null;
      const needs: NeedsHuman[] = [];
      if (replyTo.length === 0) needs.push("no_pending_incoming");
      if (replyTo.some((m) => m.attachmentType !== null))
        needs.push("unread_attachment");
      if (truncated || olderHistoryMissing || syncedBehind)
        needs.push("history_incomplete");
      if (syncFailures > 0) needs.push("sync_failing");

      const admitted = await loadReplySources(db, {
        actorId: input.actorId,
        workspaceId: input.workspaceId,
        moduleAvailabilityConfig,
      });
      if (admitted.outdated) needs.push("source_outdated");
      const sources: ReplySource[] = [];
      for (const s of admitted.sources) {
        let text = s.text;
        if (text === null && evidence)
          try {
            text = await readSourceText(evidence, {
              actorId: input.actorId,
              workspaceId: input.workspaceId,
              itemId: s.id,
            });
          } catch (e) {
            if (!isUnreadable(e)) throw e;
            if (!needs.includes("source_unreadable"))
              needs.push("source_unreadable");
          }
        sources.push({ ...s, text });
      }

      const targetFingerprint = replyTargetFingerprint({
        workspaceId: input.workspaceId,
        conversationId: conv.id,
        conversationRef: conv.conversationRef,
        participantId: conv.participantId,
        socialAccountId: conv.socialAccountId,
        accountRef: conv.accountRef,
        connectionId: conv.connectionId,
        provider: conv.provider,
        platform: conv.platform,
      });
      const coverage = replyCoverage({ ...conv, truncated, syncFailures });
      return {
        target: {
          workspaceId: input.workspaceId,
          socialAccountId: conv.socialAccountId,
          connectionId: conv.connectionId,
          platform: conv.platform,
          conversationId: conv.id,
          participantId: conv.participantId,
          participantName: conv.participantName,
          accountName: conv.accountName,
        },
        history,
        sources,
        replyTo: replyTo.map((m) => m.id),
        latestOutboundId: latestOutbound?.id ?? null,
        coverage: {
          truncated,
          olderHistoryMissing,
          syncedThrough: conv.syncedThrough,
          lastMessageAt: conv.lastMessageAt,
          syncFailures,
        },
        needsHuman: needs,
        targetFingerprint,
        coverageFingerprint: coverage.fingerprint,
        revision: revisionOf(
          history,
          sources,
          conv.incomingRevision,
          targetFingerprint,
          coverage.fields,
        ),
      };
    },
  };
}

/** Nội dung mất, sai băm, không phải UTF-8, hoặc module vừa bị tắt. Lỗi khác là sự cố và được ném tiếp. */
const isUnreadable = (e: unknown) =>
  e instanceof NotFoundError ||
  e instanceof IntegrityError ||
  e instanceof TypeError ||
  e instanceof FeatureDisabledError;

const revisionOf = (
  history: ReplyContextMessage[],
  sources: ReplySource[],
  incomingRevision: bigint,
  targetFingerprint: string,
  coverage: readonly unknown[],
) =>
  rowsFingerprintOf([
    ["incoming_revision", incomingRevision.toString()],
    ["target", targetFingerprint],
    ["coverage", ...coverage],
    ...sources.map((s) => ["source", s.type, s.id, s.kind, s.hash]),
    ...history.map((m) => [
      m.id,
      m.direction,
      m.text,
      m.attachmentType,
      m.sentAt.toISOString(),
    ]),
  ]);
