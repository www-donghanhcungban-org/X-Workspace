import { and, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";

import type { Db } from "../auth/members";
import {
  conversations,
  inboxItems,
  MESSAGE_DIRECTIONS,
  messages,
  providerConnections,
  socialAccounts,
  workspaces,
} from "../db/schema";
import {
  listConversations,
  listMessages,
  parseIsoWithOffset,
} from "../providers/actions";
import type {
  ConversationSummary,
  Platform,
  ProviderMessage,
  SocialProvider,
} from "../providers/types";
import { DEFAULT_INBOX_DAYS } from "../retention/service";
import { normalizeAttachmentType } from "../providers/types";

/** Trần mỗi lượt để một tài khoản/hội thoại quá nhiều tin không giữ job quá lâu; phần còn lại lượt sau làm tiếp. */
export const SYNC_LIMITS = {
  conversationPages: 5,
  messagePages: 5,
  backfillConversations: 10,
} as const;

/** Bản xem trước ở hộp thư; bản gốc đầy đủ nằm ở `messages.text`. */
const PREVIEW_MAX = 10_000;
const MAX_AUTHOR = 200;

export interface ConversationSyncAccount {
  /** Id `social_accounts` trong DB. */
  id: string;
  /** Id tài khoản bên nhà cung cấp. */
  externalId: string;
  platform: Platform;
}

export interface ConversationSyncResult {
  conversations: number;
  messages: number;
  /** Mục hộp thư được tạo mới hoặc cập nhật theo tin đến mới. */
  inboxUpdated: number;
  rejected: number;
  /** Hội thoại lỗi (chỉ mã an toàn); hội thoại khác vẫn chạy. */
  failed: { conversationId: string; code: string }[];
  /** Còn lịch sử chưa lấy hết (đã chạm trần trang); lượt sau đọc tiếp. */
  more: boolean;
}

type SyncTarget = ConversationSyncAccount & { keepFrom: number };

type ConvRow = typeof conversations.$inferSelect;

const clean = (s: string) => s.normalize("NFC");

/** Phần của dịch vụ bằng chứng mà đồng bộ cần (cổng hẹp: test thay được, không kéo cả dịch vụ). */
export interface EvidenceBackfill {
  backfillMessages(input: {
    workspaceId: string;
    socialAccountId?: string;
    limit?: number;
  }): Promise<{ ingested: number; failed: number; more: boolean }>;
}

/** Tạo/cập nhật hội thoại; không lùi mốc tin gần nhất, không đụng mốc đồng bộ. Dùng chung cho đồng bộ và webhook. */
export async function upsertConversationRow(
  db: Db,
  input: {
    workspaceId: string;
    socialAccountId: string;
    conversation: ConversationSummary;
    lastMessageAt: Date | null;
  },
): Promise<ConvRow> {
  const c = input.conversation;
  const [row] = await db
    .insert(conversations)
    .values({
      workspaceId: input.workspaceId,
      socialAccountId: input.socialAccountId,
      externalId: c.id,
      participantId: clean(c.participantId),
      participantName: clean(c.participantName).trim().slice(0, MAX_AUTHOR),
      lastMessageAt: input.lastMessageAt,
    })
    .onConflictDoUpdate({
      target: [conversations.socialAccountId, conversations.externalId],
      set: {
        participantId: sql`excluded.participant_id`,
        participantName: sql`excluded.participant_name`,
        lastMessageAt: sql`greatest(${conversations.lastMessageAt}, excluded.last_message_at)`,
      },
    })
    .returning();
  return row!;
}

/**
 * Tin ĐẾN mới → mục hộp thư của hội thoại (khoá: id hội thoại). Tin cũ hơn tin mục đang hiển thị thì không đụng;
 * mới hơn thì cập nhật và mở lại mục đã xử lý. Trả số mục tạo/cập nhật.
 */
export async function touchDmInbox(
  db: Db,
  conv: Pick<
    ConvRow,
    "workspaceId" | "socialAccountId" | "externalId" | "participantName"
  >,
  latest: { author: string; text: string; sentAt: Date },
): Promise<number> {
  const rows = await db
    .insert(inboxItems)
    .values({
      workspaceId: conv.workspaceId,
      socialAccountId: conv.socialAccountId,
      kind: "dm",
      externalId: conv.externalId,
      author: latest.author || conv.participantName,
      text: latest.text.slice(0, PREVIEW_MAX),
      receivedAt: latest.sentAt,
    })
    .onConflictDoUpdate({
      target: [
        inboxItems.socialAccountId,
        inboxItems.kind,
        inboxItems.externalId,
      ],
      set: {
        author: sql`excluded.author`,
        text: sql`excluded.text`,
        receivedAt: sql`excluded.received_at`,
        status: "open",
        handledBy: null,
      },
      setWhere: sql`excluded.received_at > ${inboxItems.receivedAt}`,
    })
    .returning({ id: inboxItems.id });
  return rows.length;
}

/**
 * Đồng bộ DM theo hội thoại + tin nhắn (ADR-0002, H1). Lũy đẳng: tin khử trùng theo (tài khoản, external_id),
 * mục hộp thư chỉ cập nhật/mở lại khi có tin ĐẾN mới hơn tin nó đang hiển thị.
 *
 * Giả định của nhà cung cấp (docs/research §1): hội thoại trả theo tin gần nhất trước, tin trả mới nhất trước.
 */
export function createConversationSync({
  db,
  errorCode,
  evidence,
  now = () => new Date(),
}: {
  now?: () => Date;
  db: Db;
  errorCode: (e: unknown) => string;
  /** Có thì sau mỗi lượt đồng bộ, tin mới (và tin còn thiếu từ lượt lỗi trước) được nhập vào kho bằng chứng. */
  evidence?: EvidenceBackfill;
}) {
  const upsertConversation = (
    workspaceId: string,
    account: ConversationSyncAccount,
    c: ConversationSummary,
    lastMs: number | undefined,
  ) =>
    upsertConversationRow(db, {
      workspaceId,
      socialAccountId: account.id,
      conversation: c,
      lastMessageAt: lastMs === undefined ? null : new Date(lastMs),
    });
  const touchInbox = (
    conv: ConvRow,
    latest: { author: string; text: string; sentAt: Date },
  ) => touchDmInbox(db, conv, latest);

  /** Kiểm và chuẩn hoá một tin; undefined = loại (đếm rejected). */
  function toRow(
    conv: ConvRow,
    m: ProviderMessage,
  ): (typeof messages.$inferInsert & { sentAt: Date }) | undefined {
    const ms = parseIsoWithOffset(m.sentAt);
    if (
      !m.id ||
      ms === undefined ||
      !MESSAGE_DIRECTIONS.includes(m.direction) ||
      typeof m.text !== "string"
    )
      return undefined;
    const author =
      clean(m.author ?? "")
        .trim()
        .slice(0, MAX_AUTHOR) ||
      (m.direction === "incoming" ? conv.participantName : "");
    return {
      workspaceId: conv.workspaceId,
      conversationId: conv.id,
      socialAccountId: conv.socialAccountId,
      externalId: m.id,
      identityWeak: m.identityWeak,
      providerMessageId: m.providerMessageId || null,
      direction: m.direction,
      author,
      text: clean(m.text),
      attachmentType: normalizeAttachmentType(m.attachmentType),
      sentAt: new Date(ms),
    };
  }

  /**
   * Đọc tin từ `cursor` (undefined = mới nhất) đi lùi tới mốc `stopBefore` (tin cũ hơn mốc là đã có) hoặc hết
   * trần trang. Trả cursor còn dở nếu chạm trần.
   */
  async function pullMessages(
    provider: SocialProvider,
    account: SyncTarget,
    conv: ConvRow,
    from: string | undefined,
    stopBefore: number | null,
    out: ConversationSyncResult,
  ) {
    let cursor = from;
    let newestMs: number | null = null;
    let latestIncoming: {
      author: string;
      text: string;
      sentAt: Date;
      ms: number;
    } | null = null;
    for (let page = 0; page < SYNC_LIMITS.messagePages; page++) {
      const res = await listMessages(provider, {
        platform: account.platform,
        accountId: account.externalId,
        conversationId: conv.externalId,
        cursor,
      });
      let reachedKnown = false;
      const rows = [];
      for (const m of res.items) {
        const row = toRow(conv, m);
        if (!row) {
          out.rejected++;
          continue;
        }
        // Bằng mốc vẫn lấy (có thể cùng mili giây với tin đã có); khoá duy nhất loại bản trùng.
        const ms = row.sentAt.getTime();
        if (ms < account.keepFrom || (stopBefore !== null && ms < stopBefore)) {
          reachedKnown = true;
          continue;
        }
        rows.push(row);
        newestMs = Math.max(newestMs ?? ms, ms);
      }
      if (rows.length > 0) {
        const inserted = await db
          .insert(messages)
          .values(rows)
          .onConflictDoNothing({
            target: [messages.socialAccountId, messages.externalId],
          })
          .returning({
            direction: messages.direction,
            author: messages.author,
            text: messages.text,
            sentAt: messages.sentAt,
          });
        out.messages += inserted.length;
        for (const r of inserted) {
          const ms = r.sentAt.getTime();
          if (
            r.direction === "incoming" &&
            (latestIncoming === null || ms > latestIncoming.ms)
          )
            latestIncoming = { ...r, ms };
        }
      }
      if (reachedKnown || res.nextCursor === null)
        return { newestMs, latestIncoming, rest: null };
      cursor = res.nextCursor;
    }
    return { newestMs, latestIncoming, rest: cursor ?? null };
  }

  async function syncOne(
    provider: SocialProvider,
    account: SyncTarget,
    conv: ConvRow,
    lastMs: number | undefined,
    out: ConversationSyncResult,
  ) {
    const since = conv.syncedThrough?.getTime() ?? null;
    const r = await pullMessages(
      provider,
      account,
      conv,
      undefined,
      since,
      out,
    );
    if (r.latestIncoming)
      out.inboxUpdated += await touchInbox(conv, r.latestIncoming);

    const top = Math.max(
      r.newestMs ?? -Infinity,
      lastMs ?? -Infinity,
      since ?? -Infinity,
    );
    const syncedThrough = Number.isFinite(top)
      ? new Date(top)
      : conv.syncedThrough;
    if (r.rest === null) {
      await db
        .update(conversations)
        .set({ syncedThrough })
        .where(eq(conversations.id, conv.id));
      return;
    }
    out.more = true;
    if (conv.backfillCursor !== null) {
      // Đã có một khoảng lịch sử đang chờ: chỉ giữ được một cursor, nên không tiến mốc — lượt sau đọc lại từ đầu
      // (tin trùng bị khoá duy nhất loại), không để hở khoảng nào.
      return;
    }
    await db
      .update(conversations)
      .set({
        syncedThrough,
        backfillCursor: r.rest,
        backfillUntil: since === null ? null : new Date(since),
      })
      .where(eq(conversations.id, conv.id));
  }

  /**
   * AC-RM-17: mỗi lượt chỉ đọc được một phần danh sách khi có nhiều trang. Ở đây thử lại các hội thoại còn nợ — đã biết tin
   * mới nhất (`last_message_at`) mà chưa đồng bộ tới đó — chưa được lượt này thử, có trần như `backfill`; còn nữa thì `more`.
   */
  async function retryOwed(
    provider: SocialProvider,
    account: SyncTarget,
    attempted: ReadonlySet<string>,
    out: ConversationSyncResult,
  ) {
    const owed = await db
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.socialAccountId, account.id),
          isNotNull(conversations.lastMessageAt),
          or(
            isNull(conversations.syncedThrough),
            sql`${conversations.syncedThrough} < ${conversations.lastMessageAt}`,
          ),
        ),
      )
      .orderBy(desc(conversations.lastMessageAt))
      .limit(SYNC_LIMITS.backfillConversations + attempted.size + 1);
    const todo = owed.filter((c) => !attempted.has(c.externalId));
    if (todo.length > SYNC_LIMITS.backfillConversations) out.more = true;
    for (const conv of todo.slice(0, SYNC_LIMITS.backfillConversations)) {
      try {
        await syncOne(
          provider,
          account,
          conv,
          conv.lastMessageAt?.getTime(),
          out,
        );
      } catch (e) {
        out.failed.push({
          conversationId: conv.externalId,
          code: errorCode(e),
        });
      }
    }
  }

  /** Đọc tiếp các khoảng lịch sử còn dở từ lượt trước. */
  async function backfill(
    provider: SocialProvider,
    account: SyncTarget,
    out: ConversationSyncResult,
  ) {
    const pending = await db
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.socialAccountId, account.id),
          isNotNull(conversations.backfillCursor),
        ),
      )
      .orderBy(conversations.lastMessageAt)
      .limit(SYNC_LIMITS.backfillConversations + 1);
    if (pending.length > SYNC_LIMITS.backfillConversations) out.more = true;
    for (const conv of pending.slice(0, SYNC_LIMITS.backfillConversations)) {
      try {
        const r = await pullMessages(
          provider,
          account,
          conv,
          conv.backfillCursor!,
          conv.backfillUntil?.getTime() ?? null,
          out,
        );
        // Tin cũ không mở lại mục hộp thư, trừ khi hộp thư chưa có mục nào (touchInbox tự so thời gian).
        if (r.latestIncoming)
          out.inboxUpdated += await touchInbox(conv, r.latestIncoming);
        if (r.rest !== null) out.more = true;
        await db
          .update(conversations)
          .set({
            backfillCursor: r.rest,
            backfillUntil: r.rest === null ? null : conv.backfillUntil,
          })
          .where(eq(conversations.id, conv.id));
      } catch (e) {
        out.failed.push({
          conversationId: conv.externalId,
          code: errorCode(e),
        });
      }
    }
  }

  return {
    /**
     * Lỗi khi đọc danh sách hội thoại ném ra (tầng gọi ghi mã lỗi); lỗi của từng hội thoại được ghi vào `failed`
     * và không chặn hội thoại khác.
     */
    async syncAccount(
      workspaceId: string,
      account: ConversationSyncAccount,
      provider: SocialProvider,
    ): Promise<ConversationSyncResult> {
      const out: ConversationSyncResult = {
        conversations: 0,
        messages: 0,
        inboxUpdated: 0,
        rejected: 0,
        failed: [],
        more: false,
      };
      const attempted = new Set<string>();
      const [state] = await db
        .select({
          cursor: socialAccounts.conversationCursor,
          days: workspaces.inboxRetentionDays,
          forever: workspaces.retainInboxForever,
        })
        .from(socialAccounts)
        .innerJoin(
          providerConnections,
          eq(providerConnections.id, socialAccounts.connectionId),
        )
        .innerJoin(
          workspaces,
          eq(workspaces.id, providerConnections.workspaceId),
        )
        .where(
          and(
            eq(providerConnections.workspaceId, workspaceId),
            eq(socialAccounts.id, account.id),
            eq(socialAccounts.externalId, account.externalId),
            eq(socialAccounts.platform, account.platform),
          ),
        );
      if (!state) throw new Error("Không tìm thấy tài khoản đồng bộ");
      const target: SyncTarget = {
        ...account,
        keepFrom: state.forever
          ? -Infinity
          : now().getTime() - (state.days ?? DEFAULT_INBOX_DAYS) * 86_400_000,
      };
      // Không ghi đè tiến độ nếu worker khác vừa đi tiếp.
      const checkpoint = async (next: string | null) => {
        if (next === state.cursor) return;
        await db
          .update(socialAccounts)
          .set({ conversationCursor: next })
          .where(
            and(
              eq(socialAccounts.id, account.id),
              state.cursor === null
                ? isNull(socialAccounts.conversationCursor)
                : eq(socialAccounts.conversationCursor, state.cursor),
            ),
          );
      };
      let cursor: string | undefined;
      for (let page = 0; page < SYNC_LIMITS.conversationPages; page++) {
        const res = await listConversations(provider, {
          platform: account.platform,
          accountId: account.externalId,
          cursor,
        }).catch(async (e: unknown) => {
          // Mã trong body có thể khác mã HTTP, kể cả khi cùng một cursor hết hạn.
          const status =
            e instanceof Error && "status" in e ? e.status : undefined;
          if (
            cursor &&
            (status === 410 ||
              status === 400 ||
              [
                "invalid_cursor",
                "cursor_expired",
                "pagination.invalid_cursor",
                "pagination.cursor_expired",
                "http.400",
                "http.410",
              ].includes(errorCode(e)))
          )
            await checkpoint(null);
          throw e;
        });
        for (const c of res.items) {
          if (!c.id || !c.participantId) {
            out.rejected++;
            continue;
          }
          const lastMs =
            c.lastMessageAt === null
              ? undefined
              : parseIsoWithOffset(c.lastMessageAt);
          if (c.lastMessageAt !== null && lastMs === undefined) {
            out.rejected++;
            continue;
          }
          // Cùng biên với purgeExpired: giữ tin đúng mốc, không khôi phục hội thoại đã quá hạn.
          if (lastMs !== undefined && lastMs < target.keepFrom) continue;
          const conv = await upsertConversation(
            workspaceId,
            account,
            c,
            lastMs,
          );
          out.conversations++;
          // Hội thoại đã biết không chứng minh những trang cũ hơn đã được đọc.
          if (
            lastMs !== undefined &&
            conv.syncedThrough !== null &&
            lastMs <= conv.syncedThrough.getTime()
          )
            continue;
          attempted.add(c.id);
          try {
            await syncOne(provider, target, conv, lastMs, out);
          } catch (e) {
            out.failed.push({ conversationId: c.id, code: errorCode(e) });
          }
        }
        // Luôn làm mới trang đầu. Dành các trang còn lại cho lần quét đang dở.
        if (res.nextCursor === null) {
          await checkpoint(null);
          break;
        }
        cursor = page === 0 ? (state.cursor ?? res.nextCursor) : res.nextCursor;
        if (page + 1 === SYNC_LIMITS.conversationPages) {
          await checkpoint(cursor);
          out.more = true;
        }
      }
      await retryOwed(provider, target, attempted, out);
      await backfill(provider, target, out);
      if (evidence) {
        try {
          const r = await evidence.backfillMessages({
            workspaceId,
            socialAccountId: account.id,
          });
          if (r.more) out.more = true;
        } catch (e) {
          // Tin đã lưu; bằng chứng bù ở lượt sau. Chỉ mã lỗi an toàn, không nội dung.
          out.failed.push({ conversationId: "evidence", code: errorCode(e) });
        }
      }
      return out;
    },
  };
}

export type ConversationSync = ReturnType<typeof createConversationSync>;
