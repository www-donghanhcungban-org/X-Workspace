import { z } from "zod";

import type { InboxItem, Page, Platform } from "../types";
import { parseIsoWithOffset } from "../actions";
import { SocialApiError, type SocialApiClient } from "./client";

// SocialAPI inbox comments: bài đăng trước, rồi bình luận của từng bài (docs, 2026-12-03).
const pagination = z.object({
  has_more: z.boolean(),
  next_cursor: z
    .string()
    .refine((v) => !v.includes("\0"))
    .nullish(),
});
const posts = z.object({
  data: z
    .array(
      z.object({
        account_id: z.string().min(1),
        platform: z.string().min(1),
        id: z
          .string()
          .min(1)
          .refine((v) => !v.includes("\0")),
        platform_id: z
          .string()
          .min(1)
          .refine((v) => !v.includes("\0"))
          .nullish(),
      }),
    )
    .nullable(),
  pagination,
});
const comments = z.object({
  data: z.array(
    z.object({
      id: z.string().min(1),
      author_id: z.string().nullish(),
      author_name: z.string().nullish(),
      text: z.string().nullish(),
      created_at: z.string().refine((v) => parseIsoWithOffset(v) !== undefined),
      platform: z.string().min(1),
    }),
  ),
  pagination,
});

function nextCursor(value: z.infer<typeof pagination>): string | null {
  if (!value.has_more && value.next_cursor) {
    throw new SocialApiError(
      "Phản hồi phân trang mâu thuẫn",
      200,
      "client.invalid_response",
    );
  }
  if (!value.has_more) return null;
  if (!value.next_cursor) {
    throw new SocialApiError(
      "Thiếu con trỏ trang tiếp theo",
      200,
      "client.invalid_response",
    );
  }
  return value.next_cursor;
}

const matches = (actual: string, platform: Platform) =>
  actual === platform || actual.startsWith(`${platform}_`);

/** Trả một trang bài; chỉ nhận bài thuộc tài khoản và nền tảng được yêu cầu. */
export async function listCommentPosts(
  client: SocialApiClient,
  input: {
    accountId: string;
    platform: Platform;
    cursor?: string;
  },
): Promise<Page<{ platformId: string }>> {
  const res = await client.get("/inbox/comments", posts, {
    account_id: input.accountId,
    min_comments: 1,
    limit: 100,
    cursor: input.cursor,
  });
  return {
    items: (res.data ?? [])
      .filter(
        (p) =>
          p.account_id === input.accountId &&
          matches(p.platform, input.platform),
      )
      .map((p) => ({ platformId: p.platform_id ?? p.id })),
    nextCursor: nextCursor(res.pagination),
  };
}

/** Trả một trang bình luận của bài; con trỏ là opaque, không tự giải mã. */
export async function listPostComments(
  client: SocialApiClient,
  input: {
    accountId: string;
    platform: Platform;
    postId: string;
    cursor?: string;
  },
): Promise<Page<InboxItem>> {
  const res = await client.get(
    `/inbox/comments/${encodeURIComponent(input.postId)}`,
    comments,
    {
      account_id: input.accountId,
      limit: 100,
      cursor: input.cursor,
    },
  );
  return {
    items: res.data
      .filter((c) => matches(c.platform, input.platform))
      .map((c) => ({
        id: c.id,
        platform: input.platform,
        kind: "comment",
        author:
          [c.author_name?.trim(), c.author_id].find(
            (v) => v != null && v !== "",
          ) ?? "",
        text: c.text ?? "",
        receivedAt: new Date(c.created_at).toISOString(),
      })),
    nextCursor: nextCursor(res.pagination),
  };
}
