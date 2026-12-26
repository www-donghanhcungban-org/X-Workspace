import type { BrowserContext, Page } from "@playwright/test";

/** Trạng thái hiện trên thanh của mỗi cửa sổ. `until` là mốc (ms epoch) để đếm ngược. */
export interface PanelState {
  title: string;
  status: string;
  detail: string;
  until: number | null;
  /** Nút chính: "Tạm dừng" khi đang chạy, "Tiếp tục" khi đang dừng. */
  paused: boolean;
  /** Tab do người tự mở: không có agent nên chỉ có nút chung cho tất cả. */
  guest?: boolean;
  /** Cửa sổ đang được phóng to. */
  zoomed?: boolean;
}

/** Tin từ trang gửi về chương trình. */
export type PanelEvent =
  | "ready"
  | "takeover"
  | "pause"
  | "resume"
  | "pause-all"
  | "resume-all"
  | "zoom";

interface PageApi {
  render(state: PanelState): void;
  arm(el: Element, x: number, y: number): void;
  /** Trả true nếu cú bấm vừa rồi đã bị huỷ. */
  disarm(): boolean;
}

const BINDING = "__xwCompanionEvent";

/**
 * Chạy trong trang, phải tự đủ (không dùng gì ngoài thân hàm). Ba việc:
 * 1. Vẽ thanh trạng thái, nói rõ cửa sổ do agent điều khiển, có nút tạm dừng.
 * 2. Phát hiện người chạm vào trang: chuột hoặc phím không do agent phát → báo tiếp quản.
 * 3. Chốt an toàn: khi agent bấm, cú bấm chỉ có hiệu lực trên đúng phần tử đã nhắm và tên chưa đổi. Trang xê dịch đúng lúc
 *    bấm thì cú bấm bị huỷ, không rơi vào nút khác.
 */
function install({ binding, zoom }: { binding: string; zoom: number }) {
  if (window.top !== window) return;
  const send = (kind: string) => {
    void (window as unknown as Record<string, (k: string) => Promise<void>>)[
      binding
    ]!(kind);
  };
  const nameOf = (el: Element) =>
    (el.getAttribute("aria-label") ?? el.textContent ?? "").trim();

  let state: PanelState | null = null;
  const host = document.createElement("div");
  host.id = "xw-companion";
  const root = host.attachShadow({ mode: "closed" });
  const css = new CSSStyleSheet();
  // Trang mặc định thu nhỏ 50% nên thanh này phóng ngược lại để chữ vẫn đọc được.
  css.replaceSync(`
    :host { all: initial; position: fixed; inset: 0 0 auto 0; z-index: 2147483647; zoom: ${1 / zoom}; }
    .bar { display: flex; align-items: center; gap: 8px; box-sizing: border-box; height: 34px; padding: 0 8px;
      background: #14171f; color: #fff; font: 12px/1.2 system-ui, sans-serif; }
    .text { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    button { min-height: 24px; padding: 2px 8px; border: 1px solid #a3abbd; border-radius: 4px; background: #14171f;
      color: #fff; font: inherit; cursor: pointer; }
    button:focus-visible { outline: 2px solid #8c9bff; outline-offset: 1px; }`);
  root.adoptedStyleSheets = [css];
  const bar = document.createElement("section");
  bar.className = "bar";
  bar.setAttribute("aria-label", "Điều khiển agent");
  const text = document.createElement("span");
  text.className = "text";
  // Gửi đúng ý của nhãn đang hiện chứ không gửi "đảo trạng thái"; cú thứ hai của bấm đúp bị bỏ để không đảo ngược cú đầu.
  const button = (label: string, suffix: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.addEventListener("click", (e) => {
      if (e.isTrusted && e.detail <= 1)
        send((state?.paused ? "resume" : "pause") + suffix);
    });
    return b;
  };
  const toggle = button("Tạm dừng", "");
  const all = button("Dừng tất cả", "-all");
  const enlarge = document.createElement("button");
  enlarge.type = "button";
  enlarge.textContent = "Phóng to";
  enlarge.addEventListener("click", (e) => {
    if (e.isTrusted && e.detail <= 1) send("zoom");
  });
  bar.append(text, enlarge, toggle, all);
  root.append(bar);

  const cursor = document.createElement("div");
  cursor.id = "xw-companion-cursor";
  cursor.setAttribute("aria-hidden", "true");
  const size = 14 / zoom;
  Object.assign(cursor.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: `${size}px`,
    height: `${size}px`,
    marginLeft: `${-size / 2}px`,
    marginTop: `${-size / 2}px`,
    borderRadius: "50%",
    border: `${2 / zoom}px solid #3347d6`,
    background: "rgba(140, 155, 255, 0.45)",
    pointerEvents: "none",
    zIndex: "2147483646",
    display: "none",
  });

  const draw = () => {
    if (!state) return;
    const left =
      state.until === null
        ? ""
        : ` · còn ${Math.max(0, Math.ceil((state.until - Date.now()) / 1000))} giây`;
    text.textContent = `${state.title} · ${state.status}${left}${state.detail ? ` · ${state.detail}` : ""}`;
    text.title = text.textContent;
    toggle.hidden = state.guest === true;
    enlarge.hidden = state.guest === true;
    enlarge.textContent = state.zoomed ? "Về lưới" : "Phóng to";
    toggle.textContent = state.paused ? "Tiếp tục" : "Tạm dừng";
    all.textContent = state.paused ? "Chạy tất cả" : "Dừng tất cả";
  };
  setInterval(draw, 1000);

  let armed: { el: Element; name: string; x: number; y: number } | null = null;
  let blocked = false;
  /** Người chạm vào trang trong lúc agent đang nhấn: cú bấm của agent phải bị huỷ. */
  let touched = false;
  const inside = (e: Event) =>
    armed !== null && e.target instanceof Node && armed.el.contains(e.target);
  const ours = (e: Event) => e.target === host;
  /** Cú bấm của chính agent: đúng đích, hoặc đúng toạ độ đã nhắm dù trang vừa xê dịch (khi đó `click` sẽ bị huỷ). */
  const byAgent = (e: Event) =>
    inside(e) ||
    (armed !== null &&
      e instanceof MouseEvent &&
      Math.abs(e.clientX - armed.x) <= 1 &&
      Math.abs(e.clientY - armed.y) <= 1);
  const onPress = (e: Event) => {
    // Agent không có hàm gõ phím nên mọi phím đều là của người.
    const agent = e instanceof KeyboardEvent ? false : byAgent(e);
    if (!e.isTrusted || ours(e) || agent) return;
    touched = true;
    send("takeover");
  };
  window.addEventListener("pointerdown", onPress, true);
  window.addEventListener(
    "keydown",
    (e) => {
      // Phím bổ trợ đứng riêng (Alt+Tab để đổi cửa sổ) không phải thao tác lên trang.
      if (!["Alt", "Control", "Meta", "Shift", "AltGraph"].includes(e.key))
        onPress(e);
    },
    true,
  );
  window.addEventListener(
    "click",
    (e) => {
      if (armed === null || ours(e)) return;
      if (!touched && inside(e) && nameOf(armed.el) === armed.name) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      blocked = true;
    },
    true,
  );
  window.addEventListener(
    "mousemove",
    (e) => {
      cursor.style.display = "block";
      cursor.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    },
    { capture: true, passive: true },
  );

  const api: PageApi = {
    render(next) {
      state = next;
      draw();
    },
    arm(el, x, y) {
      armed = { el, name: nameOf(el), x, y };
      blocked = false;
      touched = false;
    },
    disarm() {
      armed = null;
      return blocked;
    },
  };
  Object.defineProperty(window, "__xwCompanion", { value: api });

  // Gắn sau khi trang tải xong để không chen vào lúc React hydrate; trang dựng lại cả cây thì gắn lại.
  const mount = () => {
    const space = new CSSStyleSheet();
    space.replaceSync(`html { padding-top: ${34 / zoom}px; }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, space];
    const attach = () => {
      if (!host.isConnected) document.documentElement.append(host, cursor);
    };
    attach();
    new MutationObserver(attach).observe(document.documentElement, {
      childList: true,
    });
    send("ready");
  };
  if (document.readyState === "complete") mount();
  else window.addEventListener("load", mount, { once: true });
}

type WithApi = Window & { __xwCompanion?: PageApi };

export async function installPanel(
  context: BrowserContext,
  zoomPercent: number,
  onEvent: (page: Page, event: PanelEvent) => void,
): Promise<void> {
  await context.exposeBinding(BINDING, ({ page, frame }, kind: PanelEvent) => {
    if (frame === page.mainFrame()) onEvent(page, kind);
  });
  await context.addInitScript(install, {
    binding: BINDING,
    zoom: zoomPercent / 100,
  });
}

/** Vẽ lại thanh. Trang đang chuyển hoặc đã đóng thì bỏ qua: trang mới tự hỏi trạng thái qua sự kiện `ready`. */
export async function renderPanel(
  page: Page,
  state: PanelState,
): Promise<void> {
  await page
    .evaluate((s) => (window as WithApi).__xwCompanion?.render(s), state)
    .catch(() => undefined);
}

/** Thôi nhắm; trả true nếu chốt an toàn đã huỷ cú bấm. */
export async function disarm(page: Page): Promise<boolean> {
  // Lỗi ở đây chỉ xảy ra khi trang vừa chuyển, tức cú bấm đã có hiệu lực; trang mới luôn bắt đầu ở trạng thái chưa nhắm.
  return page
    .evaluate(() => (window as WithApi).__xwCompanion?.disarm() ?? false)
    .catch(() => false);
}
