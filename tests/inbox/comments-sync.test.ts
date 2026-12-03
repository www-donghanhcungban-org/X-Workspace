import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  commentSyncCheckpoints,
  inboxItems,
  providerConnections,
  socialAccounts,
  workspaces,
} from "@/src/db/schema";
import { syncComments } from "@/src/inbox/comments-sync";
import type { InboxItem, SocialProvider } from "@/src/providers/types";
import { createTestDb } from "../db/helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
let account: {
  id: string;
  externalId: string;
  workspaceId: string;
  platform: "facebook";
};
const item = (id: string): InboxItem => ({
  id,
  platform: "facebook",
  kind: "comment",
  author: "Lan",
  text: "Chào",
  receivedAt: "2026-12-03T05:00:00.000Z",
});
beforeEach(async () => {
  t = await createTestDb();
  const [ws] = await t.db.insert(workspaces).values({ name: "W" }).returning();
  const [connection] = await t.db
    .insert(providerConnections)
    .values({
      workspaceId: ws!.id,
      provider: "socialapi",
      label: "C",
      credentialsEnc: "test",
    })
    .returning();
  const [a] = await t.db
    .insert(socialAccounts)
    .values({
      connectionId: connection!.id,
      platform: "facebook",
      externalId: "acc",
      displayName: "A",
    })
    .returning();
  account = {
    id: a!.id,
    externalId: "acc",
    workspaceId: ws!.id,
    platform: "facebook",
  };
});
afterEach(async () => {
  await t.client.close();
});

describe("đồng bộ bình luận theo checkpoint", () => {
  it("cô lập NUL ở một bài và vẫn nhập bài khác", async () => {
    const p: SocialProvider = {
      id: "stub",
      label: "Stub",
      support: { facebook: ["comments"] },
      listCommentPosts: async () => ({
        items: [{ platformId: "bad" }, { platformId: "good" }],
        nextCursor: null,
      }),
      listPostComments: async ({ postId }) => ({
        items: [{ ...item(postId), text: postId === "bad" ? "a\0b" : "ok" }],
        nextCursor: null,
      }),
    };
    const result = await syncComments(t.db, p, account);
    expect(result).toMatchObject({ more: true, refreshFailed: true });
    expect(
      (await t.db.select().from(inboxItems)).map((r) => r.externalId),
    ).toEqual(["good"]);
  });

  it("hàng retry đầy vẫn cho phép đi tiếp khi bài lỗi đã có trong hàng", async () => {
    const pending = Array.from({ length: 1000 }, (_, i) => ({
      postId: `p${i}`,
      cursor: null,
    }));
    await t.db.insert(commentSyncCheckpoints).values({
      socialAccountId: account.id,
      state: {
        pageCursor: null,
        posts: ["p0", "good"],
        nextPageCursor: null,
        index: 0,
        commentCursor: null,
        refreshIndex: 0,
        pending,
      },
    });
    const p: SocialProvider = {
      id: "stub",
      label: "Stub",
      support: { facebook: ["comments"] },
      listCommentPosts: async () => ({ items: [], nextCursor: null }),
      listPostComments: async ({ postId }) => {
        if (postId !== "good") throw new Error("offline");
        return { items: [item("good")], nextCursor: null };
      },
    };
    const result = await syncComments(t.db, p, account);
    expect(result).toMatchObject({ more: true, refreshFailed: true });
    expect(
      (await t.db.select().from(inboxItems)).map((r) => r.externalId),
    ).toContain("good");
  });
  it("giữ bài lỗi để thử lại và tiếp tục nhập bài sau", async () => {
    let broken = true;
    const p: SocialProvider = {
      id: "stub",
      label: "Stub",
      support: { facebook: ["comments"] },
      listCommentPosts: async ({ cursor }) =>
        cursor
          ? { items: [{ platformId: "good" }], nextCursor: null }
          : { items: [{ platformId: "bad" }], nextCursor: "next" },
      listPostComments: async ({ postId }) => {
        if (postId === "bad" && broken) throw new Error("unavailable");
        return { items: [item(postId)], nextCursor: null };
      },
    };
    expect(await syncComments(t.db, p, account)).toMatchObject({
      more: true,
      refreshFailed: true,
    });
    expect(
      (await t.db.select().from(inboxItems)).map((r) => r.externalId),
    ).toContain("good");
    broken = false;
    await syncComments(t.db, p, account);
    expect(
      (await t.db.select().from(inboxItems)).map((r) => r.externalId),
    ).toContain("bad");
  });
  it("nhập bình luận mới trên bài đầu khi vòng lịch sử chưa xong", async () => {
    let newest = "old";
    const p: SocialProvider = {
      id: "stub",
      label: "Stub",
      support: { facebook: ["comments"] },
      listCommentPosts: async () => ({
        items: Array.from({ length: 30 }, (_, i) => ({ platformId: `p${i}` })),
        nextCursor: null,
      }),
      listPostComments: async ({ postId }) => ({
        items: [item(postId === "p0" ? newest : postId)],
        nextCursor: null,
      }),
    };
    expect((await syncComments(t.db, p, account)).more).toBe(true);
    newest = "new";
    expect((await syncComments(t.db, p, account)).more).toBe(true);
    const rows = await t.db.select().from(inboxItems);
    expect(rows.some((row) => row.externalId === "new")).toBe(true);
  });
  it("đi qua hai cấp phân trang, tiếp tục sau giới hạn và lặp lại không tạo trùng", async () => {
    const posts = vi.fn(async (q: { cursor?: string }) =>
      q.cursor
        ? { items: [{ platformId: "last" }], nextCursor: null }
        : {
            items: Array.from({ length: 11 }, (_, i) => ({
              platformId: `p${i}`,
            })),
            nextCursor: "next",
          },
    );
    const comments = vi.fn(async (q: { postId: string; cursor?: string }) =>
      q.postId === "last" && !q.cursor
        ? { items: [item("last-1")], nextCursor: "second" }
        : { items: [item(`${q.postId}-${q.cursor ?? "1"}`)], nextCursor: null },
    );
    const p: SocialProvider = {
      id: "stub",
      label: "Stub",
      support: { facebook: ["comments"] },
      listCommentPosts: posts,
      listPostComments: comments,
    };
    expect((await syncComments(t.db, p, account)).more).toBe(true);
    expect((await syncComments(t.db, p, account)).more).toBe(false);
    expect(await t.db.select().from(inboxItems)).toHaveLength(13);
    await syncComments(t.db, p, account);
    await syncComments(t.db, p, account);
    expect(await t.db.select().from(inboxItems)).toHaveLength(13);
    expect(posts).toHaveBeenCalledWith(
      expect.objectContaining({ cursor: "next" }),
    );
    expect(comments).toHaveBeenCalledWith(
      expect.objectContaining({ postId: "last", cursor: "second" }),
    );
  });

  it("ID quá dài không làm tiến checkpoint hoặc ghi một phần trang", async () => {
    const p: SocialProvider = {
      id: "stub",
      label: "Stub",
      support: { facebook: ["comments"] },
      listCommentPosts: async () => ({
        items: [{ platformId: "p" }],
        nextCursor: null,
      }),
      listPostComments: async () => ({
        items: [item("good"), item("x".repeat(1001))],
        nextCursor: null,
      }),
    };
    expect(await syncComments(t.db, p, account)).toMatchObject({
      more: true,
      refreshFailed: true,
    });
    expect(await t.db.select().from(inboxItems)).toHaveLength(0);
    const [cp] = await t.db
      .select()
      .from(commentSyncCheckpoints)
      .where(eq(commentSyncCheckpoints.socialAccountId, account.id));
    expect(cp!.state).toMatchObject({
      posts: null,
      index: 0,
      commentCursor: null,
      pending: [{ postId: "p", cursor: null }],
    });
  });

  it("lỗi nhà cung cấp không tiến cursor bình luận", async () => {
    const p: SocialProvider = {
      id: "stub",
      label: "Stub",
      support: { facebook: ["comments"] },
      listCommentPosts: async () => ({
        items: [{ platformId: "p" }],
        nextCursor: null,
      }),
      listPostComments: async () => {
        throw new Error("offline");
      },
    };
    expect(await syncComments(t.db, p, account)).toMatchObject({
      more: true,
      refreshFailed: true,
    });
    const [cp] = await t.db
      .select()
      .from(commentSyncCheckpoints)
      .where(eq(commentSyncCheckpoints.socialAccountId, account.id));
    expect(cp!.state).toMatchObject({
      posts: null,
      index: 0,
      commentCursor: null,
      pending: [{ postId: "p", cursor: null }],
    });
  });
});
