import { describe, expect, it, vi } from "vitest";

import { createSocialApiClient } from "@/src/providers/socialapi/client";
import {
  listCommentPosts,
  listPostComments,
} from "@/src/providers/socialapi/comments";

const json = (value: unknown) =>
  new Response(JSON.stringify(value), { status: 200 });
const page = (data: unknown, next: string | null = null) => ({
  data,
  pagination: { has_more: next !== null, next_cursor: next },
});

describe("SocialAPI: các trang bình luận", () => {
  it.each([
    {
      data: [
        {
          id: "post",
          account_id: "acc",
          platform: "facebook",
          platform_id: "bad\0id",
        },
      ],
      pagination: { has_more: false },
    },
    { data: [], pagination: { has_more: true, next_cursor: "bad\0cursor" } },
  ])("từ chối ID hoặc cursor không thể lưu PostgreSQL", async (response) => {
    const client = createSocialApiClient({
      apiKey: "test",
      fetch: vi.fn(async () => json(response)),
    });
    await expect(
      listCommentPosts(client, { accountId: "acc", platform: "facebook" }),
    ).rejects.toMatchObject({ code: "client.invalid_response" });
  });
  it("lọc bài theo tài khoản và nền tảng, giữ cursor từ nhà cung cấp", async () => {
    const fetch = vi.fn(async () =>
      json(
        page(
          [
            {
              id: "p1",
              account_id: "acc",
              platform: "facebook",
              platform_id: "post/1",
            },
            {
              account_id: "other",
              id: "p2",
              platform: "facebook",
              platform_id: "post/2",
            },
            {
              id: "p3",
              account_id: "acc",
              platform: "instagram",
              platform_id: "post/3",
            },
          ],
          "next",
        ),
      ),
    );
    const client = createSocialApiClient({ apiKey: "test", fetch });
    expect(
      await listCommentPosts(client, {
        accountId: "acc",
        platform: "facebook",
        cursor: "old",
      }),
    ).toEqual({ items: [{ platformId: "post/1" }], nextCursor: "next" });
    const url = new URL(String((fetch.mock.calls[0] as unknown[])[0]));
    expect(url.pathname).toBe("/v1/inbox/comments");
    expect(url.searchParams.get("account_id")).toBe("acc");
    expect(url.searchParams.get("cursor")).toBe("old");
    expect(url.searchParams.get("min_comments")).toBe("1");
  });

  it("dùng ID bài khi phản hồi không có platform_id như mẫu quickstart", async () => {
    const client = createSocialApiClient({
      apiKey: "test",
      fetch: vi.fn(async () =>
        json(page([{ id: "post-1", account_id: "acc", platform: "facebook" }])),
      ),
    });
    expect(
      await listCommentPosts(client, {
        accountId: "acc",
        platform: "facebook",
      }),
    ).toEqual({ items: [{ platformId: "post-1" }], nextCursor: null });
  });

  it("mã hoá ID bài, ánh xạ bình luận và không nhận nền tảng khác", async () => {
    const fetch = vi.fn(async () =>
      json(
        page([
          {
            id: "c1",
            platform: "facebook",
            author_id: "u1",
            author_name: null,
            text: "Xin chào",
            created_at: "2026-12-03T12:00:00+07:00",
          },
          {
            id: "c2",
            platform: "instagram",
            created_at: "2026-12-03T05:00:00Z",
          },
        ]),
      ),
    );
    const client = createSocialApiClient({ apiKey: "test", fetch });
    expect(
      await listPostComments(client, {
        accountId: "acc",
        platform: "facebook",
        postId: "post/1",
        cursor: "more",
      }),
    ).toEqual({
      items: [
        {
          id: "c1",
          platform: "facebook",
          kind: "comment",
          author: "u1",
          text: "Xin chào",
          receivedAt: "2026-12-03T05:00:00.000Z",
        },
      ],
      nextCursor: null,
    });
    const url = new URL(String((fetch.mock.calls[0] as unknown[])[0]));
    expect(url.pathname).toBe("/v1/inbox/comments/post%2F1");
    expect(url.searchParams.get("account_id")).toBe("acc");
    expect(url.searchParams.get("cursor")).toBe("more");
  });

  it("báo lỗi khi nhà cung cấp nói còn trang nhưng không trả cursor", async () => {
    const client = createSocialApiClient({
      apiKey: "test",
      fetch: vi.fn(async () =>
        json({ data: [], pagination: { has_more: true, next_cursor: null } }),
      ),
    });
    await expect(
      listCommentPosts(client, { accountId: "acc", platform: "facebook" }),
    ).rejects.toMatchObject({ code: "client.invalid_response" });
  });

  it("không bỏ qua cursor khi has_more mâu thuẫn", async () => {
    const client = createSocialApiClient({
      apiKey: "test",
      fetch: vi.fn(async () =>
        json({
          data: [],
          pagination: { has_more: false, next_cursor: "next" },
        }),
      ),
    });
    await expect(
      listCommentPosts(client, { accountId: "acc", platform: "facebook" }),
    ).rejects.toMatchObject({ code: "client.invalid_response" });
  });

  it("giữ nguyên ID dài do nhà cung cấp cấp", async () => {
    const id = "x".repeat(300);
    const client = createSocialApiClient({
      apiKey: "test",
      fetch: vi.fn(async () =>
        json(
          page([
            { id, platform: "facebook", created_at: "2026-12-03T05:00:00Z" },
          ]),
        ),
      ),
    });
    const result = await listPostComments(client, {
      accountId: "acc",
      platform: "facebook",
      postId: "p",
    });
    expect(result.items[0]?.id).toBe(id);
  });

  it.each([".", ".."])(
    "từ chối ID bài là đoạn đường dẫn %s",
    async (postId) => {
      const fetch = vi.fn(async () => json(page([])));
      const client = createSocialApiClient({ apiKey: "test", fetch });
      await expect(
        listPostComments(client, {
          accountId: "acc",
          platform: "facebook",
          postId,
        }),
      ).rejects.toBeDefined();
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("từ chối timestamp không có múi giờ", async () => {
    const client = createSocialApiClient({
      apiKey: "test",
      fetch: vi.fn(async () =>
        json(
          page([
            {
              id: "c",
              platform: "facebook",
              created_at: "2026-12-03T12:00:00",
            },
          ]),
        ),
      ),
    });
    await expect(
      listPostComments(client, {
        accountId: "acc",
        platform: "facebook",
        postId: "p",
      }),
    ).rejects.toMatchObject({ code: "client.invalid_response" });
  });
});
