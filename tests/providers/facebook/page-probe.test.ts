import { describe, expect, it, vi } from "vitest";
import {
  FacebookProbeError,
  probeFacebookPage,
} from "../../../src/providers/facebook/page-probe";

describe("kiểm kết nối Facebook Page", () => {
  it("kiểm Page và quyền đọc, không đưa token vào URL", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id: "123" }))
      .mockResolvedValueOnce(Response.json({ data: [] }));
    await expect(
      probeFacebookPage({
        pageId: "123",
        accessToken: "secret",
        fetch: request,
      }),
    ).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[0]![0]).not.toContain("secret");
    expect(request.mock.calls[0]![1]).toMatchObject({
      headers: { Authorization: "Bearer secret" },
      redirect: "error",
    });
  });

  it("chặn token của Page khác trước khi đọc hội thoại", async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ id: "456" }));
    await expect(
      probeFacebookPage({
        pageId: "123",
        accessToken: "secret",
        fetch: request,
      }),
    ).rejects.toMatchObject({ code: "page_mismatch" });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("không biến lỗi quyền hoặc dữ liệu sai dạng thành thành công", async () => {
    const denied = vi
      .fn()
      .mockResolvedValue(new Response("secret", { status: 403 }));
    await expect(
      probeFacebookPage({
        pageId: "123",
        accessToken: "secret",
        fetch: denied,
      }),
    ).rejects.toMatchObject({ code: "denied" });
    const bad = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id: "123" }))
      .mockResolvedValueOnce(Response.json({ error: {} }));
    await expect(
      probeFacebookPage({ pageId: "123", accessToken: "secret", fetch: bad }),
    ).rejects.toMatchObject({ code: "invalid_response" });
    await expect(
      probeFacebookPage({ pageId: "../me", accessToken: "secret", fetch: bad }),
    ).rejects.toBeInstanceOf(FacebookProbeError);
  });

  it.each([1, 2, 4, 17, 32, 341, 368, 613, 80001, 80006])(
    "xem mã Graph %i là lỗi tạm thời ngay cả khi HTTP 403",
    async (code) => {
      const request = vi
        .fn()
        .mockResolvedValue(
          Response.json(
            { error: { code, message: "secret" } },
            { status: 403 },
          ),
        );
      await expect(
        probeFacebookPage({
          pageId: "123",
          accessToken: "secret",
          fetch: request,
        }),
      ).rejects.toMatchObject({ code: "unavailable" });
    },
  );

  it("ưu tiên cờ is_transient của Graph", async () => {
    const request = vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { error: { code: 999, is_transient: true } },
          { status: 400 },
        ),
      );
    await expect(
      probeFacebookPage({
        pageId: "123",
        accessToken: "secret",
        fetch: request,
      }),
    ).rejects.toMatchObject({ code: "unavailable" });
  });

  it.each([200, 403])("lỗi đọc body HTTP %i là lỗi kết nối", async (status) => {
    const body = new ReadableStream({
      start(controller) {
        controller.error(new DOMException("disconnected", "AbortError"));
      },
    });
    const request = vi.fn().mockResolvedValue(new Response(body, { status }));
    await expect(
      probeFacebookPage({
        pageId: "123",
        accessToken: "secret",
        fetch: request,
      }),
    ).rejects.toMatchObject({ code: "unavailable" });
  });
});
