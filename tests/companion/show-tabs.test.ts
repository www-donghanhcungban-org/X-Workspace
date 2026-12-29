import type { BrowserContext, Page } from "@playwright/test";
import { expect, it, vi } from "vitest";
import { showSingleTabs } from "../../companion/session";

function browser(ids: number[]) {
  const pages = ids.map(() => ({
    isClosed: () => false,
    bringToFront: vi.fn(async () => {}),
  })) as unknown as Page[];
  const detach = vi.fn(async () => {});
  const context = {
    pages: () => pages,
    newCDPSession: async (page: Page) => ({
      send: async () => ({ windowId: ids[pages.indexOf(page)] }),
      detach,
    }),
  } as unknown as BrowserContext;
  return { context, pages, detach };
}

it("AUD-CODE-045 không đổi tab trong cửa sổ phóng to có cả tab người dùng", async () => {
  const { context, pages, detach } = browser([5, 7, 5, 5]);
  await showSingleTabs(context, pages[0]!);
  expect(pages[1]!.bringToFront).toHaveBeenCalledOnce();
  for (const i of [0, 2, 3])
    expect(pages[i]!.bringToFront).not.toHaveBeenCalled();
  expect(detach).toHaveBeenCalledTimes(4);
});

it("AUD-CODE-045 đưa cửa sổ phóng to một tab lên sau cùng", async () => {
  const { context, pages } = browser([5, 7]);
  await showSingleTabs(context, pages[0]!);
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
  await showSingleTabs(context, before[0]!);
  for (const page of pages) expect(page.bringToFront).not.toHaveBeenCalled();
});
