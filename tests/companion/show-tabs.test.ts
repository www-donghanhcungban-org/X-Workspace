import type { BrowserContext, Page } from "@playwright/test";
import { expect, it, vi } from "vitest";
import { showWindows } from "../../companion/session";

function browser(ids: number[]) {
  const pages = ids.map(() => ({
    isClosed: () => false,
    bringToFront: vi.fn(async () => {}),
  })) as unknown as Page[];
  const detach = vi.fn(async () => {});
  const send = vi.fn<
    (
      method: string,
      params: unknown,
    ) => Promise<{ bounds: { windowState: string } }>
  >(async () => ({
    bounds: { windowState: "minimized" },
  }));
  const closeSession = vi.fn(async () => {});
  const context = {
    browser: () => ({
      newBrowserCDPSession: async () => ({ send, detach: closeSession }),
    }),
    pages: () => pages,
    newCDPSession: async (page: Page) => ({
      send: async () => ({ windowId: ids[pages.indexOf(page)] }),
      detach,
    }),
  } as unknown as BrowserContext;
  return { context, pages, detach, send, closeSession };
}

it("AUD-CODE-045 không đổi tab trong cửa sổ phóng to có cả tab người dùng", async () => {
  const { context, pages, detach } = browser([5, 7, 5, 5]);
  await showWindows(context, pages[0]!, context.pages());
  expect(pages[1]!.bringToFront).toHaveBeenCalledOnce();
  for (const i of [0, 2, 3])
    expect(pages[i]!.bringToFront).not.toHaveBeenCalled();
  expect(detach).toHaveBeenCalledTimes(4);
});

it("AUD-CODE-045 đưa cửa sổ phóng to một tab lên sau cùng", async () => {
  const { context, pages } = browser([5, 7]);
  await showWindows(context, pages[0]!, context.pages());
  expect(pages[1]!.bringToFront).toHaveBeenCalledBefore(
    vi.mocked(pages[0]!.bringToFront),
  );
  expect(pages[0]!.bringToFront).toHaveBeenCalledOnce();
});

it("AUD-CODE-086 không giành lại tiêu điểm nếu có tab mới trong lúc hỏi Chrome", async () => {
  const { context, pages, detach } = browser([5, 7, 5]);
  const guest = pages.pop()!;
  const before = pages.slice();
  vi.spyOn(context, "pages").mockImplementation(() => pages.slice());
  detach.mockImplementationOnce(async () => {
    pages.push(guest);
  });
  await showWindows(context, before[0]!, context.pages());
  for (const page of pages) expect(page.bringToFront).not.toHaveBeenCalled();
});

it("AUD-CODE-087 nâng mỗi cửa sổ nhiều tab một lần, ô phóng to cuối cùng", async () => {
  const { context, pages, send, closeSession } = browser([5, 7, 5, 7]);
  await showWindows(context, pages[2]!, context.pages());
  expect(
    send.mock.calls.filter(([method]) => method === "Browser.setWindowBounds"),
  ).toEqual(
    [7, 5].flatMap((windowId) =>
      ["minimized", "normal"].map((windowState) => [
        "Browser.setWindowBounds",
        { windowId, bounds: { windowState } },
      ]),
    ),
  );
  expect(closeSession).toHaveBeenCalledTimes(2);
  for (const page of pages) expect(page.bringToFront).not.toHaveBeenCalled();
});

it("AUD-CODE-087 vẫn khôi phục khi lệnh thu nhỏ báo lỗi", async () => {
  const { context, send, closeSession } = browser([5, 5]);
  send.mockRejectedValueOnce(new Error("lost reply"));
  await expect(showWindows(context, null, context.pages())).rejects.toThrow(
    "lost reply",
  );
  expect(send).toHaveBeenLastCalledWith("Browser.setWindowBounds", {
    windowId: 5,
    bounds: { windowState: "normal" },
  });
  expect(closeSession).toHaveBeenCalledOnce();
});

it("AUD-CODE-087 đợi Chrome xác nhận thu nhỏ rồi mới khôi phục", async () => {
  const { context, send } = browser([5, 5]);
  send
    .mockResolvedValueOnce({ bounds: { windowState: "normal" } })
    .mockResolvedValueOnce({ bounds: { windowState: "normal" } });
  await showWindows(context, null, context.pages());
  expect(send.mock.calls.map(([method]) => method)).toEqual([
    "Browser.setWindowBounds",
    "Browser.getWindowBounds",
    "Browser.getWindowBounds",
    "Browser.setWindowBounds",
  ]);
});

it("AUD-CODE-087 bỏ qua cửa sổ riêng chỉ có tab khách", async () => {
  const { context, pages, send } = browser([5, 7, 7]);
  await showWindows(context, null, [pages[0]!]);
  expect(send).not.toHaveBeenCalled();
  expect(pages[0]!.bringToFront).toHaveBeenCalledOnce();
});

it("AUD-CODE-090 bỏ qua cửa sổ vừa đóng tab quản lý khi mở phiên CDP", async () => {
  const { context, pages, send, closeSession } = browser([5, 5, 7]);
  const managed = pages[0]!;
  const getBrowser = context.browser.bind(context);
  vi.spyOn(context, "browser").mockImplementation(() => {
    vi.spyOn(managed, "isClosed").mockReturnValue(true);
    return getBrowser();
  });
  await showWindows(context, null, [managed, pages[2]!]);
  expect(send).not.toHaveBeenCalled();
  expect(closeSession).toHaveBeenCalledOnce();
  expect(pages[2]!.bringToFront).toHaveBeenCalledOnce();
});

it("AUD-CODE-091 vẫn hiện ô phóng to khi cửa sổ trước đóng trong lúc thu nhỏ", async () => {
  const { context, pages, send, closeSession } = browser([5, 5, 7]);
  send
    .mockImplementationOnce(async () => {
      for (const page of pages.slice(0, 2))
        vi.spyOn(page, "isClosed").mockReturnValue(true);
      return { bounds: { windowState: "minimized" } };
    })
    .mockRejectedValue(new Error("Browser window not found"));
  await showWindows(context, pages[2]!, pages);
  expect(closeSession).toHaveBeenCalledOnce();
  expect(pages[2]!.bringToFront).toHaveBeenCalledOnce();
});

it("AUD-CODE-091 Chrome báo mất cửa sổ trước khi có sự kiện đóng tab", async () => {
  const { context, pages, send } = browser([5, 5, 7]);
  send.mockRejectedValue(new Error("Browser window not found"));
  await showWindows(context, pages[2]!, pages);
  expect(pages[2]!.bringToFront).toHaveBeenCalledOnce();
});
