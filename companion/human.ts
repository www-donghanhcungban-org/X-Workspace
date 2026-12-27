import type { Frame, Locator, Page, Response } from "@playwright/test";

import { Interrupted, type Control } from "./control.ts";
import { disarm } from "./panel.ts";
import {
  mousePath,
  readMs,
  uniform,
  type Persona,
  type Point,
  type Rng,
} from "./pacing.ts";
import { mayClick } from "./policy.ts";

/** Cú bấm bị huỷ vì đích không còn đúng; lượt này bỏ, lượt sau làm lại. */
export class ClickRefused extends Error {}

/** Hạn chờ một trang tải xong. */
export const PAGE_TIMEOUT_MS = 30_000;
const ACTION_TIMEOUT_MS = 15_000;
const MAX_SCROLL_STEPS = 60;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Đôi tay của agent trong một cửa sổ: di chuột, cuộn, đọc, bấm. Không có hàm gõ phím và không có đường bấm nào bỏ qua `mayClick`. */
export class Human {
  readonly page: Page;
  readonly control: Control;
  readonly #workspaceUrl: string;
  readonly #rng: Rng;
  readonly #persona: Persona;
  #mouse: Point = { x: 20, y: 20 };

  constructor(o: {
    page: Page;
    control: Control;
    workspaceUrl: string;
    rng: Rng;
    persona: Persona;
  }) {
    this.page = o.page;
    this.control = o.control;
    this.#workspaceUrl = o.workspaceUrl;
    this.#rng = o.rng;
    this.#persona = o.persona;
  }

  /**
   * Tải một trang của workspace. Bị ngắt khi trang cũ còn đó thì huỷ việc tải: nếu để chạy tiếp, trang mới sẽ thay trang mà người
   * vừa bắt đầu gõ. Trang mới đã hiện thì để tải nốt, vì người đang chạm vào chính trang đó.
   */
  async open(url: string): Promise<Response | null> {
    this.control.check();
    let replaced = false;
    const onNavigated = (frame: Frame) => {
      if (frame === this.page.mainFrame()) replaced = true;
    };
    this.page.on("framenavigated", onNavigated);
    const loading = this.page.goto(url, { timeout: PAGE_TIMEOUT_MS });
    try {
      return await this.control.race(loading);
    } catch (e) {
      loading.catch(() => undefined);
      if (e instanceof Interrupted && !replaced) await this.#stopLoading();
      throw e;
    } finally {
      this.page.off("framenavigated", onNavigated);
    }
  }

  async #stopLoading(): Promise<void> {
    try {
      const cdp = await this.page.context().newCDPSession(this.page);
      await cdp.send("Page.stopLoading");
      await cdp.detach();
    } catch {
      // Cửa sổ đã đóng.
    }
  }

  /** Ngập ngừng ngắn giữa hai thao tác. */
  hesitate(min = 300, max = 1_400): Promise<void> {
    return this.control.wait(uniform(this.#rng, { min, max }));
  }

  /** Cuộn bằng con lăn, từng nấc không đều, tới khi phần tử nằm gọn ở khoảng giữa cửa sổ. */
  async scrollTo(target: Locator): Promise<void> {
    await target.waitFor({ state: "visible", timeout: ACTION_TIMEOUT_MS });
    let lastScroll = NaN;
    let stuck = 0;
    for (let i = 0; i < MAX_SCROLL_STEPS; i++) {
      this.control.check();
      const { offset, height, scroll } = await target.evaluate((el) => {
        const r = el.getBoundingClientRect();
        // Phần tử cao hơn cửa sổ thì nhắm phần đầu.
        const middle = r.top + Math.min(r.height, innerHeight * 0.6) / 2;
        return {
          offset: middle - innerHeight / 2,
          height: innerHeight,
          scroll: scrollY,
        };
      });
      if (Math.abs(offset) <= height * 0.25) return;
      // Hết đường cuộn: phần tử ở đầu hoặc cuối trang nên không đưa vào giữa được.
      stuck = scroll === lastScroll ? stuck + 1 : 0;
      if (stuck >= 3) return;
      lastScroll = scroll;
      const step = Math.min(
        Math.abs(offset),
        height * uniform(this.#rng, { min: 0.18, max: 0.45 }),
      );
      this.control.check();
      await this.page.mouse.wheel(0, Math.sign(offset) * step);
      await this.control.wait(uniform(this.#rng, { min: 120, max: 420 }));
      // Chờ khung hình kế để vị trí cuộn được cập nhật, kể cả khi nhịp bị rút ngắn lúc kiểm thử.
      await this.page.evaluate(
        () =>
          new Promise<void>((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r())),
          ),
      );
    }
  }

  async #moveTo(to: Point): Promise<void> {
    for (const p of mousePath(this.#rng, this.#mouse, to)) {
      this.control.check();
      await this.page.mouse.move(p.x, p.y);
      this.#mouse = p;
      await this.control.wait(uniform(this.#rng, { min: 8, max: 22 }));
    }
  }

  async #pointIn(target: Locator): Promise<Point> {
    const box = await target.boundingBox({ timeout: ACTION_TIMEOUT_MS });
    if (!box) throw new ClickRefused("đích không còn hiển thị");
    const inner = () => uniform(this.#rng, { min: 0.25, max: 0.75 });
    return {
      x: box.x + box.width * inner(),
      y: box.y + box.height * inner(),
    };
  }

  /** Cuộn tới, đưa chuột lại gần rồi đọc; thời gian theo độ dài chữ. */
  async read(target: Locator, text?: string): Promise<void> {
    await this.scrollTo(target);
    if (this.#rng() < 0.6) await this.#moveTo(await this.#pointIn(target));
    const content = text ?? (await target.innerText());
    await this.control.wait(readMs(this.#rng, this.#persona, content));
  }

  /**
   * Bấm một liên kết hoặc nút có trong danh sách cho phép. Liên kết thì đưa chuột tới rồi mở qua `open`: cú bấm thật bắt đầu một
   * lần chuyển trang không huỷ được khi người tiếp quản giữa chừng.
   */
  async click(target: Locator): Promise<void> {
    await this.scrollTo(target);
    const info = await target.evaluate((el) => ({
      tag: el.tagName,
      name: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim(),
      href: el instanceof HTMLAnchorElement ? el.href : null,
    }));
    if (!mayClick(info, this.#workspaceUrl))
      throw new ClickRefused(`không được phép bấm "${info.name}"`);
    const point = await this.#pointIn(target);
    await this.#moveTo(point);
    await this.hesitate(120, 500);
    this.control.check();
    if (info.href !== null) {
      await this.open(info.href);
      return;
    }

    const armed = await target.evaluate(
      (el, { x, y, name }) => {
        const api = (
          window as Window & {
            __xwCompanion?: { arm(el: Element, x: number, y: number): void };
          }
        ).__xwCompanion;
        const now = (
          el.getAttribute("aria-label") ??
          el.textContent ??
          ""
        ).trim();
        const hit = document.elementFromPoint(x, y);
        if (!api || now !== name || !hit || !el.contains(hit)) return false;
        api.arm(el, x, y);
        return true;
      },
      { ...point, name: info.name },
    );
    if (!armed) throw new ClickRefused("đích đã đổi hoặc bị che");
    // Người có thể đã chạm vào trang trong lúc nhắm.
    if (this.control.interrupted) {
      await disarm(this.page);
      this.control.check();
    }
    // Từ lúc nhấn tới lúc nhả không ngắt được, nếu không chuột sẽ kẹt ở trạng thái đang giữ.
    let refused = false;
    try {
      await this.page.mouse.down();
      await sleep(uniform(this.#rng, { min: 60, max: 140 }));
    } finally {
      await this.page.mouse.up();
      refused = await disarm(this.page);
    }
    this.control.check();
    if (refused)
      throw new ClickRefused("trang xê dịch hoặc có người chạm đúng lúc bấm");
  }
}
