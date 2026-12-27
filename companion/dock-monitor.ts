import type { Page } from "@playwright/test";
import { totalsSchema, type Dock } from "./dock.ts";
import { insideWorkspace } from "./policy.ts";

/** Dùng đúng phiên Chrome và proxy đã cấu hình, một lượt cho cả nhóm. Không có đường nối thẳng dự phòng. */
export function monitorDock(dock: Dock, workspace: string, pages: Page[]) {
  let lastRead = -Infinity;
  let closed = false,
    busy = false,
    epoch = 0;
  const clear = () => {
    epoch++;
    lastRead = -Infinity;
    dock.totals(null);
  };
  async function refresh() {
    if (closed || busy) return;
    const page = pages.find(
      (p) => !p.isClosed() && insideWorkspace(p.url(), workspace),
    );
    if (!page) {
      clear();
      return;
    }
    const before = epoch;
    busy = true;
    lastRead = Date.now();
    try {
      const data = await page.evaluate(async (url) => {
        const res = await fetch(url, {
          credentials: "same-origin",
          mode: "same-origin",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(5000),
        });
        if (
          !res.ok ||
          !res.headers.get("content-type")?.startsWith("application/json")
        )
          return null;
        return res.json();
      }, workspace + "/dock");
      if (!closed && before === epoch) {
        const parsed = totalsSchema.safeParse(data);
        dock.totals(parsed.success ? parsed.data : null);
      }
    } catch {
      if (!closed) clear();
    } finally {
      busy = false;
    }
  }
  const interval = setInterval(() => void refresh(), 30000);
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    navigated(page: Page) {
      if (!insideWorkspace(page.url(), workspace)) {
        clear();
        return;
      }
      if (!timer && Date.now() - lastRead >= 30000)
        timer = setTimeout(() => {
          timer = undefined;
          void refresh();
        }, 1000);
    },
    close() {
      closed = true;
      clearInterval(interval);
      clearTimeout(timer);
    },
  };
}
