import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { createSocialApiClient } from "@/src/providers/socialapi/client";

// AC-RM-12 (docs/work/2026-12-06-reliable-messaging-agent): số request HTTP thật của một lần gửi POST bị 429 tuân đúng
// chính sách, không suy ra từ số lần claim ở sổ hành động.
const Ok = z.object({ ok: z.boolean() });
const r429 = (retryAfter?: string) =>
  Response.json(
    { error: { code: "messaging.velocity_limit" } },
    {
      status: 429,
      headers: retryAfter === undefined ? {} : { "Retry-After": retryAfter },
    },
  );
const okRes = () =>
  new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

describe("POST gửi tin bị 429", () => {
  it("mặc định thử lại tối đa một lần: 429 liên tục → đúng 2 request rồi báo lỗi 429", async () => {
    const sleep = vi.fn(async () => {});
    const fetchMock = vi.fn(async () => r429("1"));
    const c = createSocialApiClient({ apiKey: "k", fetch: fetchMock, sleep });
    await expect(c.post("/send", { t: "x" }, Ok)).rejects.toMatchObject({
      status: 429,
      retryAfter: 1,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("429 có Retry-After rồi thành công: chờ đúng giây, gửi lại cùng một thân yêu cầu", async () => {
    const sleep = vi.fn(async () => {});
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(r429("2"))
      .mockResolvedValueOnce(okRes());
    const c = createSocialApiClient({ apiKey: "k", fetch: fetchMock, sleep });
    await expect(c.post("/send", { t: "x" }, Ok)).resolves.toEqual({
      ok: true,
    });
    expect(sleep).toHaveBeenCalledWith(2000);
    const bodies = fetchMock.mock.calls.map((x) => x[1]?.body);
    expect(bodies).toEqual(['{"t":"x"}', '{"t":"x"}']);
  });

  it.each([
    "{}",
    "not JSON",
    JSON.stringify({ error: { code: "platform.facebook.rate_limit" } }),
  ])("không thử lại POST nếu 429 chưa xác nhận từ chối (%s)", async (body) => {
    const fetch = vi.fn(
      async () =>
        new Response(body, { status: 429, headers: { "Retry-After": "1" } }),
    );
    const sleep = vi.fn(async () => {});
    const c = createSocialApiClient({ apiKey: "k", fetch, sleep });
    await expect(c.post("/send", {}, Ok)).rejects.toMatchObject({
      status: 429,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("429 không có Retry-After: không thử lại (đúng 1 request)", async () => {
    const fetchMock = vi.fn(async () => r429());
    const c = createSocialApiClient({
      apiKey: "k",
      fetch: fetchMock,
      sleep: async () => {},
    });
    await expect(c.post("/send", {}, Ok)).rejects.toMatchObject({
      status: 429,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maxPostRetries: 0 tắt thử lại POST; GET vẫn dùng maxRetries riêng", async () => {
    const fetchPost = vi.fn(async () => r429("1"));
    const post = createSocialApiClient({
      apiKey: "k",
      fetch: fetchPost,
      sleep: async () => {},
      maxPostRetries: 0,
    });
    await expect(post.post("/send", {}, Ok)).rejects.toMatchObject({
      status: 429,
    });
    expect(fetchPost).toHaveBeenCalledTimes(1);

    const fetchGet = vi.fn(async () => r429("1"));
    const get = createSocialApiClient({
      apiKey: "k",
      fetch: fetchGet,
      sleep: async () => {},
      maxPostRetries: 0,
    });
    await expect(get.get("/me", Ok)).rejects.toMatchObject({ status: 429 });
    expect(fetchGet).toHaveBeenCalledTimes(3); // 1 + maxRetries mặc định (2)
  });

  it("maxPostRetries không vượt maxRetries", async () => {
    const fetchMock = vi.fn(async () => r429("1"));
    const c = createSocialApiClient({
      apiKey: "k",
      fetch: fetchMock,
      sleep: async () => {},
      maxRetries: 0,
      maxPostRetries: 5,
    });
    await expect(c.post("/send", {}, Ok)).rejects.toMatchObject({
      status: 429,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
