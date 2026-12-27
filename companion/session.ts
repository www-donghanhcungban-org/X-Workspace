import {
  chromium,
  type BrowserContext,
  type Page,
  type Request,
} from "@playwright/test";

import { Dock } from "./dock.ts";
import { launchDock } from "./dock-process.ts";
import { monitorDock } from "./dock-monitor.ts";
import { insideWorkspace } from "./policy.ts";
import { createAgent } from "./agent.ts";
import { preparePreferences } from "./chrome.ts";
import type { CompanionConfig } from "./config.ts";
import { Control } from "./control.ts";
import { tile, type Rect } from "./layout.ts";
import type { Rng } from "./pacing.ts";
import { installPanel, renderPanel, type PanelEvent } from "./panel.ts";
import { Shared } from "./routines.ts";

export interface SessionOptions {
  config: CompanionConfig;
  dock?: boolean;
  dockFactory?: typeof launchDock;
  executablePath: string;
  profileDir: string;
  shared: Shared;
  log(line: string): void;
  /** Tắt sandbox của Chrome, chỉ cho container chạy bằng root. */
  noSandbox?: boolean;
  /** Các tuỳ chọn dưới đây chỉ dùng khi kiểm thử. */
  launch?: Parameters<typeof chromium.launchPersistentContext>[1];
  timeScale?: number;
  rng?: Rng;
  /** Gọi khi mọi cửa sổ đã mở, trước khi agent bắt đầu. */
  onOpen?(context: BrowserContext): Promise<void>;
}

export interface SessionResult {
  cycles: number;
  needsHuman: number;
  /** Có cửa sổ bị sập nên phiên tự đóng; chương trình nên mở lại. */
  crashed: boolean;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Người vừa gõ ở trang đăng nhập trong chừng này thì chưa đóng cửa sổ để mở lại. */
const LOGIN_GRACE_MS = 2 * 60_000;

/** Yêu cầu chuyển trang chính của một cửa sổ. Cửa sổ vừa được trang mở ra thì chưa có khung và Playwright ném lỗi khi hỏi. */
function isMainNavigation(request: Request): boolean {
  if (!request.isNavigationRequest()) return false;
  try {
    return request.frame().parentFrame() === null;
  } catch {
    return true;
  }
}

/**
 * Wayland không cho chương trình tự đặt vị trí cửa sổ, và Chrome vẫn báo là đã đặt được. Có máy chủ X (XWayland) thì chạy qua đó
 * để các cửa sổ được chia đều.
 */
const PLATFORM_ARGS =
  process.platform === "linux" && process.env.DISPLAY
    ? ["--ozone-platform=x11"]
    : [];

/** Mở thêm cửa sổ riêng (không phải tab) cho đủ `count`, dùng chung một profile nên chỉ cần đăng nhập một lần. */
async function openWindows(
  context: BrowserContext,
  count: number,
): Promise<Page[]> {
  const first = context.pages()[0] ?? (await context.newPage());
  const cdp = await context.newCDPSession(first);
  const pages = [first];
  while (pages.length < count) {
    const opened = context.waitForEvent("page");
    await cdp.send("Target.createTarget", {
      url: "about:blank",
      newWindow: true,
    });
    pages.push(await opened);
  }
  await cdp.detach();
  return pages;
}

async function place(
  context: BrowserContext,
  page: Page,
  bounds: Rect,
): Promise<void> {
  const cdp = await context.newCDPSession(page);
  const { windowId } = await cdp.send("Browser.getWindowForTarget");
  await cdp.send("Browser.setWindowBounds", {
    windowId,
    bounds: { windowState: "normal" },
  });
  await cdp.send("Browser.setWindowBounds", { windowId, bounds });
  await cdp.detach();
}

/** Chia màn hình cho các cửa sổ; trả vùng cả màn hình và chỗ của từng cửa sổ để phóng to rồi trả về. */
async function arrange(context: BrowserContext, pages: Page[]) {
  const screen = await pages[0]!.evaluate(() => {
    const s = window.screen as Screen & {
      availLeft?: number;
      availTop?: number;
    };
    return {
      left: s.availLeft ?? 0,
      top: s.availTop ?? 0,
      width: s.availWidth,
      height: s.availHeight,
    };
  });
  const rects = tile(screen, pages.length);
  for (const [i, page] of pages.entries())
    await place(context, page, rects[i]!);
  return { screen, cells: new Map(pages.map((page, i) => [page, rects[i]!])) };
}

/** Một phiên trình duyệt: mở và xếp cửa sổ, chạy mỗi cửa sổ một agent, đóng khi tất cả đã dừng. */
export function startSession(o: SessionOptions) {
  const { config, shared, log } = o;
  const rng = o.rng ?? Math.random;
  const timeScale = o.timeScale ?? 1;
  const controls: Control[] = [];
  let dock: Dock | undefined;
  let monitor: ReturnType<typeof monitorDock> | undefined;
  let channel: ReturnType<typeof launchDock> | undefined;
  let drain = false;
  let stopped = false;
  let crashed = false;
  let ending = false;
  let allPaused = false;
  let loginTouchedAt = -Infinity;
  /** Cửa sổ đang phóng to, và cách đổi cỡ (có sau khi đã xếp cửa sổ). */
  let zoomed: Page | null = null;
  let toggleZoom: (page: Page) => Promise<void> = async () => {};
  let show: () => Promise<void> = async () => {};

  /** Chỉ tác động cửa sổ đang chạy và cửa sổ do chính lệnh này dừng: không giành lại cửa sổ người đã dừng hay tiếp quản. */
  const pauseAll = () => {
    allPaused = true;
    controls.filter((c) => !c.paused).forEach((c) => c.pause("all"));
    guests.forEach(drawGuest);
  };
  /** "Chạy tất cả" không động tới cửa sổ người đã dừng riêng hay đang tiếp quản. */
  const resumable = (c: Control) =>
    c.paused === "all" || c.paused === "dock" || c.paused === "error";
  const resumeAll = () => {
    allPaused = false;
    controls.filter(resumable).forEach((c) => c.resume());
    guests.forEach(drawGuest);
  };

  /** Tab người tự mở trong Chrome này, và những tab trong số đó người đã chạm vào. */
  const guests = new Set<Page>();
  const touchedGuests = new Set<Page>();
  const drawGuest = (page: Page) =>
    void renderPanel(page, {
      title: "Cửa sổ của bạn",
      status: "agent không làm ở đây",
      detail: "",
      until: null,
      paused: allPaused,
      guest: true,
    });

  /** Có người đang giữ một cửa sổ: không được đóng trình duyệt. */
  const held = () =>
    touchedGuests.size > 0 ||
    controls.some((c) => !c.stopped && c.paused && c.paused !== "error");
  const draining = () =>
    drain && !held() && Date.now() - loginTouchedAt >= LOGIN_GRACE_MS;
  let parked = 0;
  let finished = 0;
  let closing = false;
  /** Chờ tới khi mọi cửa sổ cùng rảnh. Có người chạm vào bất kỳ cửa sổ nào thì trả false để agent làm tiếp, không nằm chờ. */
  async function park(control: Control): Promise<boolean> {
    parked++;
    try {
      while (!closing && !stopped && !control.stopped) {
        if (!draining()) return false;
        if (parked + finished >= controls.length) closing = true;
        else await sleep(200);
      }
      return true;
    } finally {
      parked--;
    }
  }

  async function run(): Promise<SessionResult> {
    preparePreferences(o.profileDir, config.zoomPercent);
    const context = await chromium.launchPersistentContext(o.profileDir, {
      executablePath: o.executablePath,
      headless: false,
      chromiumSandbox: !o.noSandbox,
      viewport: null,
      // Chrome không tự nối thẳng khi proxy hỏng: trang báo lỗi và agent chờ.
      ...(config.proxy && { proxy: config.proxy }),
      handleSIGINT: false,
      args: [
        "--hide-crash-restore-bubble",
        // WebRTC dùng UDP, vốn không đi qua proxy HTTP: cấm để không gói nào lách ra ngoài.
        ...(config.proxy
          ? ["--webrtc-ip-handling-policy=disable_non_proxied_udp"]
          : []),
        ...(o.launch?.headless ? [] : PLATFORM_ARGS),
      ],
      ...o.launch,
    });
    try {
      const agents = new Map<
        Page,
        { control: Control; agent: ReturnType<typeof createAgent> }
      >();
      await installPanel(context, config.zoomPercent, (page, event) => {
        const entry = agents.get(page);
        // Cửa sổ của agent vừa mở cũng báo về trước khi được gắn agent.
        if (!entry) return agents.size > 0 ? onGuest(page, event) : undefined;
        if (event === "ready") return draw(page);
        // Người gõ mật khẩu ở trang đăng nhập không phải là giành quyền điều khiển.
        const atLogin = new URL(page.url()).pathname === "/login";
        if (event === "takeover" && atLogin) loginTouchedAt = Date.now();
        else if (event === "zoom")
          void toggleZoom(page).catch((e: Error) =>
            log(`Chưa đổi được cỡ cửa sổ: ${e.message}`),
          );
        else onPanel(entry.control, event);
      });
      // Agent chỉ ở trong X-Workspace: trang chính của mọi cửa sổ không rời khỏi địa chỉ này.
      const { origin } = new URL(config.workspaceUrl);
      await context.route(
        (url) => url.origin !== origin,
        (route) =>
          isMainNavigation(route.request())
            ? route.abort("blockedbyclient")
            : route.fallback(),
      );
      const draw = (page: Page) => {
        const entry = agents.get(page);
        if (entry && !page.isClosed())
          void renderPanel(page, {
            ...entry.agent.panel(),
            zoomed: zoomed === page,
          });
      };

      // Số thứ tự cửa sổ giữ nguyên qua các lần mở lại, kể cả khi người đã đóng bớt.
      const windows = config.roles.flatMap((role, i) =>
        shared.closedByUser.has(i + 1) ? [] : [{ role, window: i + 1 }],
      );
      const pages = await openWindows(context, windows.length);
      const grid = await arrange(context, pages);
      toggleZoom = async (page) => {
        const before = zoomed;
        zoomed = before === page ? null : page;
        if (before && !before.isClosed()) {
          await place(context, before, grid.cells.get(before)!);
          draw(before);
        }
        // Lần bấm sau có thể đổi `zoomed` trong lúc lần này còn đang chờ.
        const target = zoomed;
        if (target) {
          await place(context, target, grid.screen);
          await target.bringToFront();
          draw(target);
        }
      };
      show = async () => {
        for (const page of context.pages()) {
          const cell = grid.cells.get(page);
          // Cửa sổ thu nhỏ thì trở lại đúng chỗ của nó.
          if (cell)
            await place(context, page, zoomed === page ? grid.screen : cell);
          await page.bringToFront();
        }
        if (zoomed && !zoomed.isClosed()) await zoomed.bringToFront();
      };
      const overlap = [...grid.cells.values()].some((a, i, all) =>
        all.some(
          (b, j) =>
            j !== i &&
            b.top === a.top &&
            b.left > a.left &&
            b.left < a.left + a.width,
        ),
      );
      if (o.dock && overlap)
        log(
          "Một số ô gối mép. Có thể giảm --windows hoặc dùng màn hình rộng hơn.",
        );
      if (o.dock && (process.platform === "win32" || o.dockFactory)) {
        const ended = () => {
          monitor?.close();
          dock?.close();
          dock = undefined;
          if (!ending)
            log(
              "Dock đã đóng hoặc chưa được dựng. Vẫn điều khiển được trong Chrome.",
            );
        };
        try {
          dock = new Dock(
            (s) => channel?.write(s),
            async () => {
              if (zoomed) await toggleZoom(zoomed);
              await show();
            },
            overlap,
          );
          channel = (o.dockFactory ?? launchDock)((raw) => {
            void dock?.receive(raw);
          }, ended);
          if (dock) monitor = monitorDock(dock, config.workspaceUrl, pages);
        } catch {
          ended();
        }
      } else if (o.dock) log("Dock cần Windows. Dùng thanh trong Chrome.");
      const runs = pages.map((page, i) => {
        const { role, window } = windows[i]!;
        let broken = false;
        const control = new Control(() => {
          draw(page);
          dock?.changed(window);
        }, timeScale);
        controls.push(control);
        if (allPaused) control.pause("all");
        page.on("close", () => {
          if (!broken && !stopped && !ending) shared.closedByUser.add(window);
          control.stop();
        });
        page.on("crash", () => {
          // Trang sập thì thanh điều khiển cũng mất, không cứu tại chỗ được: đóng cửa sổ này rồi mở lại cả bộ khi mọi cửa sổ rảnh.
          log(
            `Cửa sổ ${window} bị sập; sẽ mở lại sau khi các cửa sổ xong lượt.`,
          );
          broken = crashed = drain = true;
          control.stop();
          void page.close().catch(() => undefined);
        });
        const agent = createAgent({
          window,
          role,
          page,
          control,
          config,
          shared,
          rng,
          log,
          timeScale,
          signal: (phase, attention) => dock?.changed(window, phase, attention),
          render: (state) =>
            void renderPanel(page, { ...state, zoomed: zoomed === page }),
          draining,
          park: () => park(control),
        });
        agents.set(page, { control, agent });
        if (dock) {
          const inside = () =>
            !closing &&
            !ending &&
            !stopped &&
            !page.isClosed() &&
            insideWorkspace(page.url(), config.workspaceUrl);
          dock.add({
            id: window,
            role,
            control,
            inside,
            focus: async () => {
              const url = page.url();
              await place(
                context,
                page,
                zoomed === page ? grid.screen : grid.cells.get(page)!,
              );
              if (
                !inside() ||
                page.url() !== url ||
                control.paused !== "takeover"
              )
                return false;
              await page.bringToFront();
              return page.evaluate(() => document.hasFocus());
            },
          });
          page.on("framenavigated", (frame) => {
            if (frame === page.mainFrame()) {
              dock?.changed(window, undefined, null);
              monitor?.navigated(page);
            }
          });
        }
        return agent;
      });
      if (stopped) controls.forEach((c) => c.stop());
      await o.onOpen?.(context);
      const results = await Promise.all(
        runs.map((agent) => agent.run().finally(() => finished++)),
      );
      // Người có thể đang gõ ở một cửa sổ mà agent đã xong việc.
      while (!stopped && held()) await sleep(200);
      return {
        cycles: results.reduce((n, r) => n + r.cycles, 0),
        needsHuman: results.reduce((n, r) => n + r.needsHuman, 0),
        crashed,
      };
    } finally {
      ending = true;
      monitor?.close();
      dock?.close();
      channel?.close();
      await context.close();
    }
  }

  function onGuest(page: Page, event: PanelEvent) {
    if (event === "ready") {
      if (!guests.has(page)) {
        guests.add(page);
        page.once("close", () => {
          guests.delete(page);
          touchedGuests.delete(page);
        });
      }
      drawGuest(page);
    } else if (event === "takeover") touchedGuests.add(page);
    else if (event === "pause-all") pauseAll();
    else if (event === "resume-all") resumeAll();
  }

  function onPanel(
    control: Control,
    event: Exclude<PanelEvent, "ready" | "zoom">,
  ) {
    if (event === "takeover") control.pause("takeover");
    else if (event === "pause") {
      if (!control.paused) control.pause("user");
    } else if (event === "pause-all") pauseAll();
    else if (event === "resume-all") resumeAll();
    else control.resume();
  }

  return {
    done: run(),
    pauseAll,
    resumeAll,
    /** Đưa mọi cửa sổ lên trước, đúng chỗ. */
    show: () =>
      show().catch((e: Error) => log(`Chưa đưa được cửa sổ lên: ${e.message}`)),
    /** Phím tắt chung: còn cửa sổ nào đang chạy thì dừng hết; chỉ chạy lại khi tất cả đã dừng. Trả việc vừa làm. */
    togglePause(): "paused" | "resumed" | "held" {
      const running = controls.length
        ? controls.some((c) => !c.stopped && !c.paused)
        : !allPaused;
      if (running) {
        pauseAll();
        return "paused";
      }
      const any = allPaused || controls.some(resumable);
      resumeAll();
      return any ? "resumed" : "held";
    },
    /** Đóng êm để mở lại: chờ mọi cửa sổ xong lượt và không có người đang dùng; trong lúc hoãn, agent vẫn làm tiếp. */
    drain() {
      drain = true;
    },
    stop() {
      stopped = true;
      controls.forEach((c) => c.stop());
    },
  };
}

export type Session = ReturnType<typeof startSession>;
