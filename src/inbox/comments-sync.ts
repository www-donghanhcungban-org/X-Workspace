import { and, eq } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "../db/types";
import { commentSyncCheckpoints, inboxItems } from "../db/schema";
import { SocialApiError } from "../providers/socialapi";
import type { Platform, SocialProvider } from "../providers/types";

const safeStateString = z.string().refine((value) => !value.includes("\0"));
const stateSchema = z.object({
  pageCursor: safeStateString.nullable(),
  posts: z.array(safeStateString).max(100).nullable(),
  nextPageCursor: safeStateString.nullable(),
  index: z.number().int().nonnegative(),
  commentCursor: safeStateString.nullable(),
  refreshIndex: z.number().int().nonnegative().default(0),
  pending: z
    .array(
      z.object({
        postId: safeStateString.min(1),
        cursor: safeStateString.nullable(),
      }),
    )
    .max(1000)
    .default([]),
});
type State = z.infer<typeof stateSchema>;
const initial = (): State => ({
  pageCursor: null,
  posts: null,
  nextPageCursor: null,
  index: 0,
  commentCursor: null,
  refreshIndex: 0,
  pending: [],
});
const invalid = (message: string) =>
  new SocialApiError(message, 200, "client.invalid_response");

/** Một lượt giới hạn số yêu cầu. Ghi trang và checkpoint nguyên tử; không giữ giao dịch khi gọi mạng. */
export async function syncComments(
  db: Db,
  provider: SocialProvider,
  account: {
    id: string;
    externalId: string;
    workspaceId: string;
    platform: Platform;
  },
): Promise<{ inserted: number; more: boolean; refreshFailed: boolean }> {
  if (!provider.listCommentPosts || !provider.listPostComments)
    throw invalid("Thiếu adapter bình luận");
  await db
    .insert(commentSyncCheckpoints)
    .values({ socialAccountId: account.id, state: initial() })
    .onConflictDoNothing();
  let inserted = 0;
  // Kiểm bài mới nhất ở mỗi lượt và xoay vòng trang đầu, để lịch sử không giữ tin mới nhiều giờ.
  const [beforeRefresh] = await db
    .select()
    .from(commentSyncCheckpoints)
    .where(eq(commentSyncCheckpoints.socialAccountId, account.id));
  if (!beforeRefresh) throw invalid("Thiếu checkpoint");
  const checked = stateSchema.safeParse(beforeRefresh.state);
  if (!checked.success) throw invalid("Checkpoint không hợp lệ");
  const latest = await provider.listCommentPosts({
    platform: account.platform,
    accountId: account.externalId,
  });
  const selected = latest.items.length
    ? [...new Set([0, checked.data.refreshIndex % latest.items.length])]
    : [];
  const recentItems: Awaited<
    ReturnType<NonNullable<SocialProvider["listPostComments"]>>
  >["items"] = [];
  let refreshFailed = false;
  for (const i of selected) {
    try {
      const page = await provider.listPostComments({
        platform: account.platform,
        accountId: account.externalId,
        postId: latest.items[i]!.platformId,
      });
      if (
        page.items.some(
          (it) =>
            it.kind !== "comment" ||
            it.platform !== account.platform ||
            Buffer.byteLength(it.id, "utf8") > 1000 ||
            !it.id ||
            [it.id, it.author, it.text].some((value) => value.includes("\0")) ||
            !Number.isFinite(Date.parse(it.receivedAt)),
        )
      )
        throw invalid("Bình luận không thể lưu an toàn");
      recentItems.push(...page.items);
    } catch {
      refreshFailed = true;
    }
  }
  const refreshSaved = await db.transaction(async (tx) => {
    const updated = await tx
      .update(commentSyncCheckpoints)
      .set({
        state: {
          ...checked.data,
          refreshIndex: latest.items.length
            ? (checked.data.refreshIndex + 1) % latest.items.length
            : 0,
        },
        version: beforeRefresh.version + 1,
      })
      .where(
        and(
          eq(commentSyncCheckpoints.socialAccountId, account.id),
          eq(commentSyncCheckpoints.version, beforeRefresh.version),
        ),
      )
      .returning({ id: commentSyncCheckpoints.socialAccountId });
    if (!updated.length) return null;
    if (!recentItems.length) return 0;
    const rows = await tx
      .insert(inboxItems)
      .values(
        recentItems.map((it) => ({
          workspaceId: account.workspaceId,
          socialAccountId: account.id,
          kind: "comment" as const,
          externalId: it.id,
          author: it.author.normalize("NFC").trim().slice(0, 200),
          text: it.text.normalize("NFC").slice(0, 10000),
          receivedAt: new Date(it.receivedAt),
        })),
      )
      .onConflictDoNothing({
        target: [
          inboxItems.socialAccountId,
          inboxItems.kind,
          inboxItems.externalId,
        ],
      })
      .returning({ id: inboxItems.id });
    return rows.length;
  });
  if (refreshSaved === null) return { inserted, more: true, refreshFailed };
  inserted += refreshSaved;
  for (let calls = 0; calls < 10; calls++) {
    const [checkpoint] = await db
      .select()
      .from(commentSyncCheckpoints)
      .where(eq(commentSyncCheckpoints.socialAccountId, account.id));
    if (!checkpoint) throw invalid("Thiếu checkpoint");
    const parsed = stateSchema.safeParse(checkpoint.state);
    if (!parsed.success) throw invalid("Checkpoint không hợp lệ");
    const s = parsed.data;
    if (s.posts !== null && s.index >= s.posts.length)
      throw invalid("Vị trí bài không hợp lệ");
    let next: State = s;
    let items: Awaited<
      ReturnType<NonNullable<SocialProvider["listPostComments"]>>
    >["items"] = [];
    let completed = false;
    if (calls === 0 && s.pending.length > 0) {
      const pending = s.pending[0]!;
      try {
        const page = await provider.listPostComments({
          platform: account.platform,
          accountId: account.externalId,
          postId: pending.postId,
          cursor: pending.cursor ?? undefined,
        });
        if (page.nextCursor !== null && page.nextCursor === pending.cursor)
          throw invalid("Con trỏ bình luận lặp");
        if (
          page.items.some(
            (it) =>
              it.kind !== "comment" ||
              it.platform !== account.platform ||
              Buffer.byteLength(it.id, "utf8") > 1000 ||
              !it.id ||
              [it.id, it.author, it.text].some((value) =>
                value.includes("\0"),
              ) ||
              !Number.isFinite(Date.parse(it.receivedAt)),
          )
        )
          throw invalid("Bình luận không thể lưu an toàn");
        items = page.items;
        next = {
          ...s,
          pending: [
            ...s.pending.slice(1),
            ...(page.nextCursor === null
              ? []
              : [{ postId: pending.postId, cursor: page.nextCursor }]),
          ],
        };
      } catch {
        refreshFailed = true;
        next = { ...s, pending: [...s.pending.slice(1), pending] };
      }
    } else if (s.posts === null) {
      const page = await provider.listCommentPosts({
        platform: account.platform,
        accountId: account.externalId,
        cursor: s.pageCursor ?? undefined,
      });
      if (page.nextCursor !== null && page.nextCursor === s.pageCursor)
        throw invalid("Con trỏ bài lặp");
      if (page.items.length === 0) {
        completed = page.nextCursor === null;
        next = {
          ...initial(),
          pending: s.pending,
          refreshIndex: s.refreshIndex,
          pageCursor: page.nextCursor,
        };
      } else {
        next = {
          ...s,
          posts: page.items.map((p) => p.platformId),
          index: 0,
          nextPageCursor: page.nextCursor,
          commentCursor: null,
        };
      }
    } else {
      let page;
      try {
        page = await provider.listPostComments({
          platform: account.platform,
          accountId: account.externalId,
          postId: s.posts[s.index]!,
          cursor: s.commentCursor ?? undefined,
        });
        if (page.nextCursor !== null && page.nextCursor === s.commentCursor)
          throw invalid("Con trỏ bình luận lặp");
        if (
          page.items.some(
            (it) =>
              it.kind !== "comment" ||
              it.platform !== account.platform ||
              Buffer.byteLength(it.id, "utf8") > 1000 ||
              it.id.length === 0 ||
              [it.id, it.author, it.text].some((value) =>
                value.includes("\0"),
              ) ||
              !Number.isFinite(Date.parse(it.receivedAt)),
          )
        )
          throw invalid("Bình luận không thể lưu an toàn");
        items = page.items;
      } catch {
        page = undefined;
        refreshFailed = true;
        const entry = { postId: s.posts[s.index]!, cursor: s.commentCursor };
        const exists = s.pending.some(
          (p) => p.postId === entry.postId && p.cursor === entry.cursor,
        );
        if (!exists && s.pending.length >= 1000)
          throw invalid("Hàng thử lại bình luận đã đầy");
        const pending = exists ? s.pending : [...s.pending, entry];
        if (s.index + 1 < s.posts.length)
          next = { ...s, pending, index: s.index + 1, commentCursor: null };
        else {
          completed = s.nextPageCursor === null;
          next = {
            ...initial(),
            pending,
            refreshIndex: s.refreshIndex,
            pageCursor: s.nextPageCursor,
          };
        }
      }
      if (page) {
        if (page.nextCursor !== null)
          next = { ...s, commentCursor: page.nextCursor };
        else if (s.index + 1 < s.posts.length)
          next = { ...s, index: s.index + 1, commentCursor: null };
        else {
          completed = s.nextPageCursor === null;
          next = {
            ...initial(),
            pending: s.pending,
            refreshIndex: s.refreshIndex,
            pageCursor: s.nextPageCursor,
          };
        }
      }
    }
    if (!stateSchema.safeParse(next).success)
      throw invalid("Checkpoint không hợp lệ");
    const saved = await db.transaction(async (tx) => {
      const updated = await tx
        .update(commentSyncCheckpoints)
        .set({ state: next, version: checkpoint.version + 1 })
        .where(
          and(
            eq(commentSyncCheckpoints.socialAccountId, account.id),
            eq(commentSyncCheckpoints.version, checkpoint.version),
          ),
        )
        .returning({ id: commentSyncCheckpoints.socialAccountId });
      if (!updated.length) return null;
      if (!items.length) return 0;
      const rows = await tx
        .insert(inboxItems)
        .values(
          items.map((it) => ({
            workspaceId: account.workspaceId,
            socialAccountId: account.id,
            kind: "comment" as const,
            externalId: it.id,
            author: it.author.normalize("NFC").trim().slice(0, 200),
            text: it.text.normalize("NFC").slice(0, 10000),
            receivedAt: new Date(it.receivedAt),
          })),
        )
        .onConflictDoNothing({
          target: [
            inboxItems.socialAccountId,
            inboxItems.kind,
            inboxItems.externalId,
          ],
        })
        .returning({ id: inboxItems.id });
      return rows.length;
    });
    if (saved === null) return { inserted, more: true, refreshFailed };
    inserted += saved;
    if (completed)
      return {
        inserted,
        more: next.pending.length > 0,
        refreshFailed: refreshFailed || next.pending.length > 0,
      };
  }
  return { inserted, more: true, refreshFailed };
}
