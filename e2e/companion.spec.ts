import { randomUUID } from "node:crypto";
import { createSocket } from "node:dgram";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import {
  chromium,
  expect,
  test,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import pg from "pg";

import { parseConfig } from "../companion/config";
import { Control } from "../companion/control";
import { ClickRefused, Human } from "../companion/human";
import { installPanel, type PanelEvent } from "../companion/panel";
import { NOTHING_WAITING, Shared } from "../companion/routines";
import type { Snapshot } from "../companion/dock";
import { startSession, type SessionOptions } from "../companion/session";

// F-010: Companion chạy thật với trình duyệt của Playwright (CI không có màn hình nên chạy ẩn). Khoảng chờ rút ngắn để
// test nhanh; thứ tự thao tác giữ nguyên.
test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "Companion là chương trình máy tính");
});

const PASSWORD = "mat-khau-du-dai-123";
const FAST = 200;

/** Đẩy đồng hồ mà agent đọc (chạy cùng tiến trình với test), để không phải chờ hết giờ thật. */
function shiftedClock() {
  const RealDate = Date;
  let ms = 0;
  globalThis.Date = class extends RealDate {
    constructor(...args: unknown[]) {
      super(...((args.length ? args : [RealDate.now() + ms]) as [number]));
    }
    static override now() {
      return RealDate.now() + ms;
    }
  } as DateConstructor;
  return {
    shift: (by: number) => void (ms = by),
    restore: () => void (globalThis.Date = RealDate),
  };
}

async function createWorkspace(page: Page, email: string): Promise<string> {
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Chưa có tài khoản? Tạo mới" })
    .click();
  await page.getByLabel("Tên hiển thị").fill("Người thử");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill(PASSWORD);
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.getByLabel(/Tên workspace/).fill("Shop Companion");
  await page.getByRole("button", { name: "Tạo workspace" }).click();
  await expect(page).toHaveURL(/\/app\/[0-9a-f-]{36}$/);
  const url = page.url();
  await page.getByRole("link", { name: "Kết nối" }).click();
  await page.getByLabel("Nhãn (để phân biệt các kết nối)").fill("Demo");
  await page.getByLabel(/Khoá API/).fill("k");
  await page.getByRole("button", { name: "Thêm kết nối" }).click();
  const item = page.getByRole("listitem", { name: "Kết nối Demo" });
  await item.getByText("Thêm tài khoản vào kết nối này").click();
  await item.getByLabel("Mã tài khoản (id bên nhà cung cấp)").fill("page-1");
  await item.getByLabel("Tên hiển thị").fill("Trang Một");
  await item.getByRole("button", { name: "Thêm tài khoản" }).click();
  await expect(item.getByText("Trang Một", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Hộp thư" }).click();
  await page.getByRole("button", { name: "Đồng bộ Trang Một" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã nhập" }),
  ).toBeVisible();
  return url;
}

/** Khách nhắn thêm sau tin trả lời cuối: hội thoại chuyển sang chờ trả lời. */
async function customerWrites(workspaceUrl: string): Promise<void> {
  const db = new pg.Client({ connectionString: process.env.E2E_DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      `insert into messages (workspace_id, conversation_id, social_account_id, external_id, direction, author, text, sent_at)
       select workspace_id, id, social_account_id, $2, 'incoming', 'Khách demo', 'Shop tư vấn giúp mình với', now() + interval '1 minute'
       from conversations where workspace_id = $1`,
      [workspaceUrl.split("/").at(-1), `e2e-${randomUUID()}`],
    );
  } finally {
    await db.end();
  }
}

/** Mở Companion và đăng nhập ở cửa sổ đầu, như người dùng. */
async function openCompanion(o: {
  workspaceUrl: string;
  email: string;
  profileDir: string;
  args: string[];
  timeScale: number;
}) {
  const lines: string[] = [];
  let opened!: (c: BrowserContext) => void;
  const windows = new Promise<BrowserContext>((r) => (opened = r));
  const session = startSession({
    config: parseConfig(["--url", o.workspaceUrl, ...o.args]),
    executablePath: process.env.PW_CHROMIUM_PATH ?? chromium.executablePath(),
    profileDir: o.profileDir,
    shared: new Shared(),
    log: (line) => lines.push(line),
    noSandbox: true,
    // Playwright Test tự chèn tuỳ chọn thiết bị vào mọi trình duyệt mở trong test; Companion dùng cửa sổ thật nên bỏ.
    launch: {
      headless: true,
      deviceScaleFactor: undefined,
      isMobile: undefined,
      hasTouch: undefined,
    },
    timeScale: o.timeScale,
    onOpen: async (c) => opened(c),
  });
  const context = await Promise.race([
    windows,
    session.done.then(() => {
      throw new Error("phiên kết thúc trước khi mở cửa sổ");
    }),
  ]);
  const first = context.pages()[0]!;
  await first.getByLabel("Email").pressSequentially(o.email);
  await first.getByLabel("Mật khẩu").fill(PASSWORD);
  await first.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  return { session, context, lines };
}

test.describe("trên máy chủ thật", () => {
  test.skip(!process.env.E2E_DATABASE_URL, "cần E2E_DATABASE_URL");
  test.setTimeout(120_000);

  test("F-010/AC-01 F-010/AC-04 F-010/AC-07: 4 cửa sổ zoom 50% chờ đăng nhập, tự làm việc, không gửi gì", async ({
    page,
  }, info) => {
    const email = `companion-${randomUUID()}@example.com`;
    const workspaceUrl = await createWorkspace(page, email);
    await customerWrites(workspaceUrl);
    const { session, context, lines } = await openCompanion({
      workspaceUrl,
      email,
      profileDir: info.outputPath("profile"),
      args: ["--max-cycles", "2"],
      timeScale: FAST,
    });
    try {
      expect(context.pages()).toHaveLength(4);
      const first = context.pages()[0]!;
      await expect(first).toHaveURL((u) => u.href.startsWith(workspaceUrl), {
        timeout: 20_000,
      });
      expect(await first.evaluate(() => devicePixelRatio)).toBeCloseTo(0.5);
      const result = await session.done;
      expect(lines.filter((l) => l.includes("lỗi "))).toEqual([]);
      expect(result.cycles).toBe(8);
    } finally {
      session.stop();
      await session.done.catch(() => undefined);
    }

    // Máy chủ E2E không bật AI: agent đọc hội thoại, thử nhờ AI một lần, báo người.
    expect(lines.filter((l) => l.includes("AI chưa dùng được"))).toHaveLength(
      1,
    );
    await page.goto(`${workspaceUrl}/conversations`);
    await page
      .getByRole("list", { name: "Danh sách hội thoại" })
      .getByRole("link")
      .first()
      .click();
    await expect(
      page.getByRole("heading", { name: "Trả lời", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("region", { name: "Lịch sử gửi" })).toHaveCount(
      0,
    );
  });

  test("F-010/AC-05: người bấm vào một cửa sổ thì chỉ agent của cửa sổ đó dừng", async ({
    page,
  }, info) => {
    const email = `companion-${randomUUID()}@example.com`;
    const workspaceUrl = await createWorkspace(page, email);
    const { session, context, lines } = await openCompanion({
      workspaceUrl,
      email,
      profileDir: info.outputPath("profile"),
      args: ["--roles", "posts,posts,posts,posts"],
      timeScale: 60,
    });
    const cycles = (n: number) =>
      lines.filter((l) => l.startsWith(`Agent ${n} `)).length;
    try {
      await expect
        .poll(() => cycles(2), { timeout: 40_000 })
        .toBeGreaterThan(0);
      const taken = context.pages()[1]!;
      // Vùng trống của trang: cú bấm không làm gì ngoài việc báo có người.
      await taken.mouse.click(5, 800);
      await taken.waitForTimeout(500);
      const before = cycles(2);
      const others = cycles(1);
      await expect
        .poll(() => cycles(1), { timeout: 40_000 })
        .toBeGreaterThan(others + 1);
      expect(cycles(2)).toBe(before);
    } finally {
      session.stop();
      await session.done.catch(() => undefined);
    }
  });
});

/** Máy chủ giả có đúng cấu trúc các trang mà agent đọc; dùng cho các ca khó dựng trên ứng dụng thật (mất mạng, bài lỗi…). */
test.describe("vòng đời phiên", () => {
  test.setTimeout(60_000);
  const ID = "00000000-0000-4000-8000-000000000001";
  let server: Server | undefined;
  let base: string;
  /** Mã trả về cho mọi trang khi khác 200. */
  let status: number;
  let postItems: string;
  let thread: string;
  /** Trang danh sách hội thoại: mỗi phần tử là tên các khách ở một trang. */
  let lists: string[][];
  /** Địa chỉ mọi yêu cầu máy chủ đã nhận. */
  let hits: string[];
  /** Trả lời trang Đăng bài chậm chừng này. */
  let delayMs: number;
  let silent: boolean;
  /** Trang Đăng bài gửi ngay phần đầu, phần còn lại chậm chừng này. */
  let restDelayMs: number;
  let signedIn: boolean;
  /** Số câu hỏi đăng nhập đầu tiên không được trả lời. */
  let muteAsks: number;

  test.beforeEach(async () => {
    status = 200;
    lists = [["c1"]];
    hits = [];
    delayMs = 0;
    silent = false;
    restDelayMs = 0;
    signedIn = true;
    muteAsks = 0;
    postItems = "";
    thread = "";
    server = createServer(async (req, res) => {
      hits.push(req.url!);
      if (silent) return;
      const [path, query] = req.url!.replace(`/app/${ID}`, "").split("?");
      if (path === "/api/auth/get-session") {
        if (muteAsks-- > 0) return;
        res.setHeader("content-type", "application/json");
        return void res.end(signedIn ? '{"user":{}}' : "null");
      }
      if (!signedIn && path !== "/login")
        return void res.writeHead(302, { location: "/login" }).end();
      if (path === "/dock") {
        res.setHeader("content-type", "application/json");
        return void res.end(
          JSON.stringify({
            inbox: 5,
            drafts: 2,
            uncertain: null,
            posts: 0,
            hermes: null,
            calls: null,
            limit: null,
          }),
        );
      }
      if (path === "/login") {
        res.setHeader("content-type", "text/html; charset=utf-8");
        return void res.end(
          '<label>Mật khẩu <input type="password" /></label>',
        );
      }
      if (["/posts", "/conversations"].includes(path!) && delayMs > 0)
        await new Promise((r) => setTimeout(r, delayMs));
      const at = Number(new URLSearchParams(query).get("cursor") ?? 0);
      const title =
        { "/posts": "Đăng bài", "/conversations": "Hội thoại" }[path!] ?? "Mở";
      const link = (to: string, name: string) =>
        `<a href="/app/${ID}${to}">${name}</a>`;
      const body =
        path === "/posts"
          ? `<ul aria-label="Danh sách bài đăng">${postItems}</ul>`
          : path === "/conversations"
            ? `<ul aria-label="Danh sách hội thoại">${lists[at]!.map((c) => `<li>${link(`/conversations/${c}`, `Khách ${c}`)}</li>`).join("")}</ul>${lists[at + 1] ? link(`/conversations?cursor=${at + 1}`, "Tải thêm") : ""}`
            : path!.startsWith("/conversations/")
              ? link("/conversations", "← Hội thoại") + thread
              : "";
      res.writeHead(status, { "content-type": "text/html; charset=utf-8" });
      if (restDelayMs > 0 && path === "/posts") {
        res.write(
          `<title>mới</title><nav aria-label="Điều hướng chính">${link("/posts", "Đăng bài")}</nav><textarea aria-label="Ô soạn"></textarea>${" ".repeat(2_000)}`,
        );
        await new Promise((r) => setTimeout(r, restDelayMs));
        return void res.end("<main><h1>Đăng bài</h1><p>phần cuối</p></main>");
      }
      res.end(
        status === 200
          ? `<nav aria-label="Điều hướng chính">${link("/posts", "Đăng bài")} ${link("/conversations", "Hội thoại")}</nav>
             <main><h1>${title}</h1>${body}<textarea aria-label="Ô soạn"></textarea></main>`
          : "lỗi",
      );
    });
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}/app/${ID}`;
  });
  test.afterEach(async () => {
    // Test bị bỏ qua (cấu hình điện thoại) thì phần chuẩn bị chưa chạy.
    if (!server) return;
    server.closeAllConnections();
    await new Promise((r) => server!.close(r));
  });

  async function start(
    args: string[] = [],
    role = "posts",
    timeScale = FAST,
    shared = new Shared(),
    dockFactory?: SessionOptions["dockFactory"],
  ) {
    const lines: string[] = [];
    let opened!: (c: BrowserContext) => void;
    const windows = new Promise<BrowserContext>((r) => (opened = r));
    const session = startSession({
      dock: Boolean(dockFactory),
      dockFactory,
      config: parseConfig([
        ...["--url", base, "--roles", Array(4).fill(role).join()],
        ...args,
      ]),
      executablePath: process.env.PW_CHROMIUM_PATH ?? chromium.executablePath(),
      profileDir: test.info().outputPath("profile"),
      shared,
      log: (line) => lines.push(line),
      noSandbox: true,
      launch: {
        headless: true,
        deviceScaleFactor: undefined,
        isMobile: undefined,
        hasTouch: undefined,
      },
      timeScale,
      onOpen: async (c) => opened(c),
    });
    const context = await windows;
    let done = false;
    void session.done.then(() => (done = true));
    return {
      session,
      pages: context.pages(),
      lines,
      isDone: () => done,
      /** Số lượt agent `n` đã làm. */
      cycles: (n: number) =>
        lines.filter((l) => l.startsWith(`Agent ${n} `)).length,
    };
  }
  type Started = Awaited<ReturnType<typeof start>>;
  const working = (s: Started, n: number) => {
    const from = s.cycles(n);
    return expect
      .poll(() => s.cycles(n), { timeout: 20_000 })
      .toBeGreaterThan(from + 1);
  };
  /** Người bấm vào ô soạn và gõ; đang chuyển trang thì thử lại tới khi chữ nằm yên. */
  const typeInto = (page: Page) =>
    expect(async () => {
      await page.getByLabel("Ô soạn").click({ timeout: 1_000 });
      await page.keyboard.type("Dạ em");
      await page.waitForTimeout(300);
      await expect(page.getByLabel("Ô soạn")).toHaveValue(/Dạ em/, {
        timeout: 100,
      });
    }).toPass({ timeout: 15_000 });

  test("F-012/AC-01 F-012/AC-04: tổng theo phiên thật, giữ đúng ô qua dừng và chạy nhóm", async () => {
    let snap!: Snapshot;
    let send!: (raw: unknown) => void;
    const s = await start(
      ["--rest", "10m-11m"],
      "posts",
      FAST,
      new Shared(),
      (receive, ended) => {
        send = receive;
        return {
          write: (state) => {
            snap = state;
          },
          close: ended,
        };
      },
    );
    try {
      await expect.poll(() => snap.totals?.drafts, { timeout: 12000 }).toBe(2);
      await expect.poll(() => snap.slots[0]?.state).toBe("rest");
      expect(snap.slots[0]?.canTake).toBe(true);
      send({
        session: snap.session,
        seq: snap.seq,
        request: 1,
        kind: "take",
        id: 1,
        rev: snap.slots[0]!.rev,
      });
      await expect.poll(() => snap.ack?.request).toBe(1);
      expect(snap.slots[0]?.state).toBe("takeover");
      send({ session: snap.session, seq: snap.seq, request: 2, kind: "pause" });
      expect(snap.slots.slice(1).every((slot) => slot.state === "dock")).toBe(
        true,
      );
      send({
        session: snap.session,
        seq: snap.seq,
        request: 3,
        kind: "resume",
      });
      expect(snap.slots[0]?.state).toBe("takeover");
      expect(snap.slots.slice(1).every((slot) => slot.state !== "dock")).toBe(
        true,
      );
      expect(JSON.stringify(snap)).not.toContain(base);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-010/AC-05: dừng tất cả, người gõ ở một cửa sổ, chạy tất cả: cửa sổ đó vẫn của người", async () => {
    const s = await start();
    try {
      await working(s, 3);
      expect(s.session.togglePause()).toBe("paused");
      await typeInto(s.pages[2]!);
      expect(s.session.togglePause()).toBe("resumed");
      await working(s, 1);
      await expect(s.pages[2]!.getByLabel("Ô soạn")).toHaveValue(/Dạ em/);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-010/AC-05: có cửa sổ dừng riêng, phím tắt chung dừng các cửa sổ còn lại chứ không chạy lại nó", async () => {
    const s = await start();
    try {
      await working(s, 2);
      await typeInto(s.pages[0]!);
      expect(s.session.togglePause()).toBe("paused");
      await s.pages[1]!.waitForTimeout(300);
      const before = s.lines.length;
      await s.pages[1]!.waitForTimeout(1_500);
      expect(s.lines.length).toBe(before);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-010/AC-02 F-010/AC-05: có Chrome mới khi người đang giữ một cửa sổ: cửa sổ khác vẫn làm, trả lại thì mới mở lại", async () => {
    const s = await start();
    try {
      await working(s, 2);
      await typeInto(s.pages[1]!);
      s.session.drain();
      await working(s, 1);
      await working(s, 4);
      expect(s.isDone()).toBe(false);
      await expect(s.pages[1]!.getByLabel("Ô soạn")).toHaveValue(/Dạ em/);
      // Nút Tiếp tục nằm trong shadow root đóng nên bấm theo toạ độ: ngay trái nút "Chạy tất cả" ở mép phải thanh.
      const width = await s.pages[1]!.evaluate(() => innerWidth);
      await expect(async () => {
        await s.pages[1]!.mouse.click(width - 260, 34);
        await expect.poll(s.isDone, { timeout: 4_000 }).toBe(true);
      }).toPass({ timeout: 20_000 });
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-010/AC-05: agent đã xong mà người đang gõ thì chưa đóng cửa sổ", async () => {
    // Nhịp chậm hơn các ca khác để cửa sổ 1 xong trước khi cả bốn cùng xong.
    const s = await start(["--max-cycles", "1"], "posts", 20);
    try {
      await expect.poll(() => s.cycles(1), { intervals: [50] }).toBe(1);
      s.session.pauseAll();
      await typeInto(s.pages[0]!);
      s.session.resumeAll();
      await expect
        .poll(() => s.lines.length, { timeout: 20_000 })
        .toBeGreaterThanOrEqual(4);
      await s.pages[0]!.waitForTimeout(1_000);
      expect(s.isDone()).toBe(false);
      await expect(s.pages[0]!.getByLabel("Ô soạn")).toHaveValue(/Dạ em/);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-010/AC-06: máy chủ trả 502 rồi sống lại thì agent tự vào lại", async () => {
    status = 502;
    const s = await start();
    try {
      await s.pages[0]!.waitForTimeout(2_000);
      expect(s.cycles(1)).toBe(0);
      status = 200;
      await working(s, 1);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-010/AC-06: trang mở cửa sổ ra ngoài X-Workspace bị chặn, chương trình không chết; cửa sổ sập thì báo mở lại", async () => {
    const s = await start();
    try {
      await working(s, 2);
      const popup = s.pages[1]!.context().waitForEvent("page");
      await s.pages[1]!.evaluate(
        () => void window.open("http://ngoai.example/", "_blank"),
      );
      const outside = await popup;
      await expect(outside.getByText("ERR_BLOCKED_BY_CLIENT")).toBeVisible();
      await outside.close();
      await working(s, 2);

      await s.pages[3]!.goto("chrome://crash").catch(() => undefined);
      const result = await s.session.done;
      expect(result.crashed).toBe(true);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-011/AC-05: mọi yêu cầu của cửa sổ đi qua proxy; proxy tắt thì dừng, không nối thẳng", async () => {
    const via: string[] = [];
    let direct = 0;
    server!.prependListener("request", (req) => {
      if (!req.headers["x-qua-proxy"]) direct++;
    });
    const originPort = (server!.address() as AddressInfo).port;
    const origin = new URL(base).origin;
    const proxy = createServer((req, res) => {
      via.push(req.url!);
      // Chỉ nối tới máy chủ của test: Chrome cũng gọi HTTP ra ngoài ở nền.
      const asked = new URL(req.url!);
      if (asked.origin !== origin) return void res.writeHead(502).end();
      const up = request(
        {
          host: "127.0.0.1",
          port: originPort,
          path: asked.pathname + asked.search,
          headers: { ...req.headers, "x-qua-proxy": "1" },
          method: req.method,
        },
        (r) => {
          res.writeHead(r.statusCode!, r.headers);
          r.pipe(res);
        },
      );
      up.on("error", () => res.destroy());
      req.pipe(up);
    });
    // Chrome tự nối tới dịch vụ của Google ở nền; proxy giả không cho đi tiếp.
    proxy.on("connect", (_, socket) => socket.destroy());
    await new Promise<void>((r) => proxy.listen(0, "127.0.0.1", r));
    const port = (proxy.address() as AddressInfo).port;
    let udpPackets = 0;
    const udp = createSocket("udp4", () => udpPackets++);
    await new Promise<void>((r) => udp.bind(0, "127.0.0.1", r));
    const s = await start(["--proxy", `http://127.0.0.1:${port}`]);
    try {
      await working(s, 1);
      expect(via.some((u) => u.startsWith(base))).toBe(true);
      // WebRTC dùng UDP nên không qua được proxy HTTP: phải bị chặn, không được đi thẳng.
      await s.pages[0]!.context()
        .newPage()
        .then(async (tab) => {
          await tab.goto(`${base}/posts`);
          await tab.evaluate(async (port) => {
            const rtc = new RTCPeerConnection({
              iceServers: [{ urls: `stun:127.0.0.1:${port}` }],
            });
            rtc.createDataChannel("x");
            await rtc.setLocalDescription(await rtc.createOffer());
          }, udp.address().port);
          await tab.waitForTimeout(2_000);
          await tab.close();
        });
      expect(udpPackets).toBe(0);
      expect(direct).toBe(0);
      proxy.closeAllConnections();
      await new Promise((r) => proxy.close(r));
      await expect
        .poll(() => s.lines.filter((l) => l.includes("lỗi ")).length, {
          timeout: 45_000,
        })
        .toBeGreaterThan(0);
      expect(direct).toBe(0);
    } finally {
      s.session.stop();
      await s.session.done;
      proxy.closeAllConnections();
      udp.close();
    }
  });

  test("F-010/AC-05: người gõ lúc agent đang tải lại trang thì việc tải bị huỷ, chữ không mất", async () => {
    // Nhịp chậm để kịp gõ trong lúc trang đang tải.
    const s = await start([], "posts", 20);
    const page = s.pages[0]!;
    try {
      await expect.poll(() => s.cycles(1), { timeout: 30_000 }).toBe(1);
      delayMs = 3_000;
      await page.waitForRequest((r) => r.url().endsWith("/posts"), {
        timeout: 30_000,
      });
      await page.keyboard.press("Tab");
      // Trình duyệt tự điền lại ô khi tải lại cùng địa chỉ, nên phải đánh dấu chính trang này.
      await page.evaluate(() => (document.title = "trang của người"));
      await page.getByLabel("Ô soạn").evaluate((el) => el.focus());
      await page.keyboard.type("Dạ em");
      await page.waitForTimeout(4_000);
      expect(await page.title()).toBe("trang của người");
      await expect(page.getByLabel("Ô soạn")).toHaveValue(/Dạ em/);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-010/AC-05: người gõ lúc trang mới đã hiện nhưng chưa tải xong thì trang vẫn tải nốt, còn thanh điều khiển", async () => {
    const s = await start([], "posts", 20);
    const page = s.pages[0]!;
    try {
      await expect.poll(() => s.cycles(1), { timeout: 30_000 }).toBe(1);
      restDelayMs = 3_000;
      await expect.poll(() => page.title(), { timeout: 30_000 }).toBe("mới");
      await page.keyboard.press("Tab");
      await expect(page.getByText("phần cuối")).toBeVisible({ timeout: 8_000 });
      await expect(page.locator("#xw-companion")).toBeAttached();
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-010/AC-05: người gõ ngay sau khi agent bấm liên kết thì trang không bị thay", async () => {
    const s = await start([], "replies", 20);
    const page = s.pages[0]!;
    try {
      await expect(page).toHaveURL(/conversations\/c1$/, { timeout: 30_000 });
      delayMs = 2_500;
      await page.waitForRequest((r) => r.url().endsWith("/conversations"), {
        timeout: 40_000,
      });
      await page.keyboard.press("Tab");
      await page.waitForTimeout(3_500);
      await expect(page).toHaveURL(/conversations\/c1$/);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-010/AC-05: bấm Chạy tất cả ở chính cửa sổ đang tiếp quản: cửa sổ đó vẫn của người, cửa sổ khác chạy", async () => {
    const s = await start();
    const mine = s.pages[2]!;
    try {
      await working(s, 3);
      s.session.pauseAll();
      await typeInto(mine);
      const width = await mine.evaluate(() => innerWidth);
      await expect(async () => {
        const before = s.cycles(1);
        await mine.mouse.click(width - 60, 34);
        await expect
          .poll(() => s.cycles(1), { timeout: 4_000 })
          .toBeGreaterThan(before);
      }).toPass({ timeout: 15_000 });
      await expect(mine.getByLabel("Ô soạn")).toHaveValue(/Dạ em/);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-010/AC-05: cửa sổ dừng vì lỗi lặp lại: Chạy tất cả cho nó chạy tiếp", async () => {
    test.setTimeout(120_000);
    const clock = shiftedClock();
    let ms = 0;
    // Mỗi lần lỗi phải chờ hết hạn 30 giây mở workspace: cho đồng hồ chạy nhanh.
    const hurry = setInterval(() => clock.shift((ms += 5_000)), 250);
    try {
      const s = await start(["--rest", "10s-20s"]);
      try {
        await working(s, 1);
        status = 503;
        const failed = (n: number) =>
          s.lines.some((l) => l.startsWith(`Agent ${n} `) && l.includes("5/5"));
        await expect
          .poll(() => [1, 2, 3, 4].every(failed), { timeout: 50_000 })
          .toBe(true);
        clearInterval(hurry);
        status = 200;
        expect(s.session.togglePause()).toBe("resumed");
        await Promise.all([1, 2, 3, 4].map((n) => working(s, n)));
      } finally {
        s.session.stop();
        await s.session.done;
      }
    } finally {
      clearInterval(hurry);
      clock.restore();
    }
  });

  test("F-010/AC-05: đang giải lao vẫn giữ hội thoại trang đang mở, cửa sổ khác không chen vào", async () => {
    const clock = shiftedClock();
    const shared = new Shared();
    try {
      const s = await start(["--rest", "10s-20s"], "replies", 20, shared);
      try {
        await expect
          .poll(() => shared.claims.size, { timeout: 30_000 })
          .toBe(1);
        const [[key, holder]] = [...shared.claims] as [[string, number]];
        // Quá mốc làm liền dài nhất: xong lượt này là giải lao, ít nhất 15 giây ở nhịp của test.
        clock.shift(75 * 60_000);
        await expect.poll(() => s.cycles(holder), { timeout: 30_000 }).toBe(1);
        await s.pages[0]!.waitForTimeout(4_000);
        expect(s.cycles(holder)).toBe(1);
        expect(shared.claims.get(key)).toBe(holder);
      } finally {
        s.session.stop();
        await s.session.done;
      }
    } finally {
      clock.restore();
    }
  });

  test("F-010/AC-01 F-010/AC-06: câu hỏi đăng nhập bị treo vẫn vào được sau khi người đăng nhập, và dừng được ngay", async () => {
    signedIn = false;
    muteAsks = 1;
    const s = await start();
    try {
      for (const page of s.pages) await expect(page).toHaveURL(/login$/);
      signedIn = true;
      await working(s, 2);
    } finally {
      s.session.stop();
      await s.session.done;
    }
    signedIn = false;
    muteAsks = Infinity;
    const stuck = await start();
    await expect(stuck.pages[0]!).toHaveURL(/login$/);
    await stuck.pages[0]!.waitForTimeout(1_000);
    const from = Date.now();
    stuck.session.stop();
    await stuck.session.done;
    expect(Date.now() - from).toBeLessThan(4_000);
  });

  test("F-010/AC-01: cửa sổ đang chờ đăng nhập rơi vào trang lỗi không cản các cửa sổ khác", async () => {
    signedIn = false;
    const s = await start();
    try {
      for (const page of s.pages) await expect(page).toHaveURL(/login$/);
      // Làm hỏng đúng cửa sổ đang giữ nhịp hỏi: cửa sổ hỏi hai lần liền.
      const asks: Page[] = [];
      for (const page of s.pages)
        page.on("request", (r) => {
          if (r.url().endsWith("/api/auth/get-session")) asks.push(page);
        });
      await expect
        .poll(() => asks.length > 1 && asks.at(-1) === asks.at(-2), {
          timeout: 30_000,
        })
        .toBe(true);
      const asker = asks.at(-1)!;
      await asker.goto("http://ngoai.example/").catch(() => undefined);
      signedIn = true;
      for (const n of [1, 2, 3, 4]) await working(s, n);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-010/AC-03: đăng nhập lại sau khi đã hết giờ làm thì không làm lượt nào", async () => {
    signedIn = false;
    const clock = shiftedClock();
    const hhmm = (h: number) => {
      const d = new Date(Date.now() + h * 3_600_000);
      return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    };
    try {
      const s = await start(["--hours", `${hhmm(-1)}-${hhmm(1)}`]);
      try {
        for (const page of s.pages) await expect(page).toHaveURL(/login$/);
        clock.shift(2 * 3_600_000);
        signedIn = true;
        for (const page of s.pages)
          await expect(page).toHaveURL(base, { timeout: 20_000 });
        await s.pages[0]!.waitForTimeout(2_000);
        for (const n of [1, 2, 3, 4]) expect(s.cycles(n)).toBe(0);
      } finally {
        s.session.stop();
        await s.session.done;
      }
    } finally {
      clock.restore();
    }
  });

  test("F-010/AC-05: tab người tự mở: nút Dừng tất cả có tác dụng, đang dùng thì không bị đóng", async () => {
    const s = await start();
    try {
      await working(s, 1);
      const tab = await s.pages[0]!.context().newPage();
      await tab.goto(`${base}/posts`);
      await typeInto(tab);
      s.session.drain();
      await working(s, 2);
      expect(s.isDone()).toBe(false);
      const width = await tab.evaluate(() => innerWidth);
      await expect(async () => {
        await tab.mouse.click(width - 60, 34);
        await tab.waitForTimeout(300);
        const before = s.lines.length;
        await tab.waitForTimeout(1_000);
        expect(s.lines.length).toBe(before);
      }).toPass({ timeout: 15_000 });
      await expect(tab.getByLabel("Ô soạn")).toHaveValue(/Dạ em/);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  /** Cỡ và trạng thái thật của cửa sổ chứa trang, hỏi thẳng Chrome. */
  async function windowOf(page: Page) {
    const cdp = await page.context().newCDPSession(page);
    const { bounds } = await cdp.send("Browser.getWindowForTarget");
    await cdp.detach();
    const { left, top, width, height, windowState } = bounds;
    return {
      left: left!,
      top: top!,
      width: width!,
      height: height!,
      windowState: windowState!,
    };
  }

  test("F-010/AC-09: Phóng to một cửa sổ rồi Về lưới; mỗi lúc một cửa sổ, không tính là tiếp quản", async () => {
    const s = await start();
    const [one, two] = s.pages as [Page, Page];
    try {
      await working(s, 1);
      const cells = [await windowOf(one), await windowOf(two)];
      const width = await one.evaluate(() => innerWidth);
      // Thanh điều khiển nằm trong shadow kín: bấm dò từ phần chữ sang phải, nút gặp đầu tiên là Phóng to.
      let x = width - 600;
      await expect(async () => {
        await one.mouse.click((x += 20), 34);
        await one.waitForTimeout(200);
        expect((await windowOf(one)).width).toBeGreaterThan(cells[0]!.width!);
      }).toPass({ timeout: 20_000, intervals: [50] });
      await working(s, 1);

      // Phóng to cửa sổ khác thì cửa sổ trước tự về ô của nó.
      // Không chờ phản hồi: agent chuyển trang giữa chừng thì ngữ cảnh mất dù lệnh đã đi.
      const zoom = (page: Page) =>
        page.evaluate(() => {
          void (
            window as unknown as {
              __xwCompanionEvent(kind: string): Promise<void>;
            }
          ).__xwCompanionEvent("zoom");
        });
      await zoom(two);
      await expect.poll(() => windowOf(one)).toMatchObject(cells[0]!);
      await expect
        .poll(async () => (await windowOf(two)).width)
        .toBeGreaterThan(cells[1]!.width!);
      await zoom(two);
      await expect.poll(() => windowOf(two)).toMatchObject(cells[1]!);

      // Hai lệnh sát nhau (bấm đúp) không được làm hỏng lượt đầu.
      await Promise.all([zoom(one), zoom(one)]);
      // Lượt đầu còn đang chờ đặt cửa sổ; lệnh sau đó đến sớm sẽ che mất lỗi.
      await one.waitForTimeout(500);
      // Ô cũ khớp ngay cả khi lệnh chưa chạy: chờ một lượt phóng to sau đó rồi mới đọc log.
      await zoom(two);
      await expect
        .poll(async () => (await windowOf(two)).width)
        .toBeGreaterThan(cells[1]!.width!);
      await expect.poll(() => windowOf(one)).toMatchObject(cells[0]!);
      expect(s.lines.join("\n")).not.toMatch(/Cannot read properties/);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-010/AC-08: gọi cửa sổ lên thì cửa sổ thu nhỏ trở lại đúng ô", async () => {
    const s = await start();
    const page = s.pages[2]!;
    try {
      await working(s, 3);
      const cell = await windowOf(page);
      const cdp = await page.context().newCDPSession(page);
      const { windowId } = await cdp.send("Browser.getWindowForTarget");
      await cdp.send("Browser.setWindowBounds", {
        windowId,
        bounds: { windowState: "minimized" },
      });
      await cdp.detach();
      await s.session.show();
      await expect.poll(() => windowOf(page)).toMatchObject(cell);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  test("F-010/AC-05: cửa sổ người đã đóng không quay lại khi Chrome được mở lại", async () => {
    const shared = new Shared();
    const first = await start([], "posts", FAST, shared);
    await working(first, 3);
    await first.pages[2]!.close();
    first.session.drain();
    await first.session.done;
    const again = await start([], "posts", FAST, shared);
    try {
      expect(again.pages).toHaveLength(3);
      await working(again, 4);
      expect(again.cycles(3)).toBe(0);
    } finally {
      again.session.stop();
      await again.session.done;
    }
  });

  test("F-010/AC-06: máy chủ treo thì bấm dừng vẫn thoát ngay", async () => {
    silent = true;
    const s = await start();
    await expect.poll(() => hits.length).toBeGreaterThan(0);
    const from = Date.now();
    s.session.stop();
    await s.session.done;
    expect(Date.now() - from).toBeLessThan(10_000);
  });

  test("F-010/AC-01 F-010/AC-03: chạy lần đầu ngoài giờ làm vẫn vào workspace nhưng không làm lượt nào", async () => {
    const hour = (h: number) =>
      `${String((new Date().getHours() + h) % 24).padStart(2, "0")}:00`;
    const s = await start(["--hours", `${hour(3)}-${hour(4)}`], "posts", 100);
    try {
      for (const page of s.pages)
        await expect(page).toHaveURL(base, { timeout: 20_000 });
      await s.pages[0]!.waitForTimeout(2_000);
      expect(s.lines).toEqual([]);
    } finally {
      s.session.stop();
      await s.session.done;
    }
  });

  const PROPOSE = `<form><button type="button" onclick="KQ">Nhờ AI gợi ý nháp</button><span role="status"></span></form>`;
  const opened = () =>
    hits
      .filter((u) => u.includes("/conversations/"))
      .map((u) => u.split("/").at(-1)!);

  test("F-010/AC-07: AI soạn được nháp thì báo chờ duyệt, mỗi hội thoại một lần, lật cả trang sau", async () => {
    lists = [["c1", "c2"], ["c3", "c4"], ["c5"]];
    thread = PROPOSE.replace(
      "KQ",
      "this.form.outerHTML='<textarea aria-label=&quot;Nháp (phiên bản 1)&quot;>Dạ</textarea>'",
    );
    const s = await start(["--max-cycles", "4"], "replies");
    await s.session.done;
    expect(
      s.lines.filter((l) => l.includes("đã soạn nháp, chờ người duyệt")),
    ).toHaveLength(5);
    expect(opened().sort()).toEqual(["c1", "c2", "c3", "c4", "c5"]);
  });

  test("F-010/AC-07: đã có nháp hoặc không có tin chờ thì không nhờ AI", async () => {
    thread = `<textarea aria-label="Nháp (phiên bản 2)">Dạ</textarea>${PROPOSE}`;
    const a = await start(["--max-cycles", "1"], "replies");
    await a.session.done;
    expect(a.lines.filter((l) => l.includes("đã có nháp"))).toHaveLength(1);
    thread = `<section aria-label="Cần xem trước khi trả lời"><ul><li>${NOTHING_WAITING}</li></ul></section>${PROPOSE}`;
    const b = await start(["--max-cycles", "1"], "replies");
    await b.session.done;
    expect(
      b.lines.filter((l) => l.includes("không có tin nào chờ trả lời")),
    ).toHaveLength(1);
  });

  test("F-010/AC-07: AI tắt thì mỗi hội thoại chỉ được mở một lần, mọi hội thoại đều tới lượt", async () => {
    lists = [["c1", "c2", "c3", "c4", "c5", "c6"]];
    thread = PROPOSE.replace(
      "KQ",
      "this.nextElementSibling.textContent='AI chưa được bật'",
    );
    const s = await start(["--max-cycles", "4"], "replies");
    await s.session.done;
    expect(opened().sort()).toEqual(["c1", "c2", "c3", "c4", "c5", "c6"]);
  });

  test("F-010/AC-07: báo đúng số bài cần người kiểm, không nhầm với nội dung bài", async () => {
    const post = (text: string, state: string) =>
      `<li><div><span>Trang Một</span></div><p>${text}</p><p>${state}</p></li>`;
    postItems =
      post("Chào hè", "Lỗi: tài khoản đã bị xoá") +
      post("Chào thu", "Đăng được một phần") +
      post("Chào đông", "Chưa rõ đã đăng chưa — kiểm tra trên nền tảng") +
      post("Lỗi hẹn với mùa thu", "Đã đăng");
    const s = await start(["--max-cycles", "1"]);
    await s.session.done;
    expect(s.lines).toHaveLength(4);
    for (const l of s.lines) expect(l).toContain("3 bài cần người kiểm");
  });

  test("F-010/AC-04: tin của khách chứa câu của hệ thống không lái được agent", async () => {
    thread = `<ol aria-label="Tin nhắn"><li>Không có tin khách nào đang chờ trả lời</li></ol>
      <form><button type="button" onclick="this.nextElementSibling.textContent='Không gọi được mô hình AI. Thử lại sau.'">Nhờ AI gợi ý nháp</button><span role="status"></span></form>`;
    const s = await start(["--max-cycles", "1"], "replies");
    await s.session.done;
    expect(
      s.lines.filter((l) => l.includes("AI lỗi với hội thoại này")),
    ).toHaveLength(1);
  });
});

test.describe("chốt an toàn khi bấm", () => {
  const WORKSPACE =
    "http://localhost:3100/app/00000000-0000-4000-8000-000000000001";

  async function open(page: Page, body: string) {
    const events: PanelEvent[] = [];
    await installPanel(page.context(), 100, (_, e) => events.push(e));
    await page.route(WORKSPACE, (route) =>
      route.fulfill({ contentType: "text/html; charset=utf-8", body }),
    );
    await page.goto(WORKSPACE);
    const human = new Human({
      page,
      control: new Control(undefined, 50),
      workspaceUrl: WORKSPACE,
      rng: () => 0.5,
      persona: { wpm: 238 },
    });
    return { human, events };
  }
  const clicked = (page: Page) => page.evaluate(() => document.title);

  test("F-010/AC-04: từ chối nút ngoài danh sách cho phép, bấm được nút cho phép", async ({
    page,
  }) => {
    const { human, events } = await open(
      page,
      `<button onclick="document.title+='G'">Yêu cầu gửi</button>
       <div style="height:2000px"></div>
       <button onclick="document.title+='N'">Nhờ AI gợi ý nháp</button>`,
    );
    await expect(
      human.click(page.getByRole("button", { name: "Yêu cầu gửi" })),
    ).rejects.toThrow(ClickRefused);
    expect(await clicked(page)).toBe("");
    await human.click(page.getByRole("button", { name: "Nhờ AI gợi ý nháp" }));
    expect(await clicked(page)).toBe("N");
    // Cú bấm của chính agent không bị nhầm là người.
    expect(events).not.toContain("takeover");
  });

  test("F-010/AC-04: nút đổi thành nút khác ngay lúc bấm thì cú bấm bị huỷ", async ({
    page,
  }) => {
    const { human } = await open(
      page,
      `<button onmousedown="this.textContent='Yêu cầu gửi'" onclick="document.title+='G'">Nhờ AI gợi ý nháp</button>`,
    );
    await expect(
      human.click(page.getByRole("button", { name: "Nhờ AI gợi ý nháp" })),
    ).rejects.toThrow(ClickRefused);
    expect(await clicked(page)).toBe("");
  });

  test("F-010/AC-05: người gõ phím trong lúc agent đang nhấn chuột thì cú bấm của agent bị huỷ", async ({
    page,
  }) => {
    const { human, events } = await open(
      page,
      `<button onclick="document.title+='N'">Nhờ AI gợi ý nháp</button>`,
    );
    // Gõ ngay sau khi chuột nhấn xuống, trước khi nhả.
    const down = page.mouse.down.bind(page.mouse);
    page.mouse.down = async () => {
      await down();
      await page.keyboard.press("a");
    };
    await expect(
      human.click(page.getByRole("button", { name: "Nhờ AI gợi ý nháp" })),
    ).rejects.toThrow(ClickRefused);
    expect(await clicked(page)).toBe("");
    expect(events).toContain("takeover");
  });

  test("F-010/AC-05: chuột và phím của người báo tiếp quản, phím bổ trợ thì không", async ({
    page,
  }) => {
    const { events } = await open(page, `<p>Trang</p>`);
    await page.keyboard.press("Alt");
    await page.waitForTimeout(100);
    expect(events).not.toContain("takeover");
    await page.keyboard.press("a");
    await expect.poll(() => events).toContain("takeover");
  });
});
