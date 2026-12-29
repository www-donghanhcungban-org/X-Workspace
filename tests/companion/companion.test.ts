import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  chromeStore,
  ensureLatestChrome,
  preparePreferences,
  removeOldChrome,
  withStallTimeout,
  type ChromeStore,
} from "../../companion/chrome";
import { ConfigError, parseConfig } from "../../companion/config";
import { Control, Interrupted } from "../../companion/control";
import { claimInstance, instanceAddress } from "../../companion/instance";
import { MIN_WINDOW_WIDTH, tile, type Rect } from "../../companion/layout";
import {
  breakMs,
  createPersona,
  humanInterval,
  mousePath,
  msUntilWork,
  READ_WPM,
  readMs,
  type Rng,
} from "../../companion/pacing";
import {
  readSettings,
  toRemember,
  withSaved,
  writeSettings,
} from "../../companion/settings";
import {
  insideWorkspace,
  mayClick,
  PROPOSE_BUTTON,
} from "../../companion/policy";
import { NEEDS_HUMAN_LABEL } from "../../src/conversations/reply-context";
import {
  AI_CALL_FAILED,
  NOTHING_WAITING,
  AI_UNAVAILABLE,
  Shared,
} from "../../companion/routines";
import { describeAskError } from "@/src/ai/labels";
import {
  AiBudgetError,
  AiDisabledError,
  AiNotAllowedError,
  ModelError,
} from "@/src/ai/port";

const WS =
  "https://may-chu.example.com/app/00000000-0000-4000-8000-00000000000a";

/** Dãy giả ngẫu nhiên tất định (mulberry32). */
function seeded(seed: number): Rng {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const sample = (n: number, f: (rng: Rng) => number) => {
  const rng = seeded(7);
  return Array.from({ length: n }, () => f(rng));
};

describe("F-010/AC-01: chia màn hình 4-8 cửa sổ", () => {
  const fullHd: Rect = { left: 0, top: 0, width: 1920, height: 1080 };
  const screens: Rect[] = [
    fullHd,
    { left: 0, top: 25, width: 1440, height: 875 },
    { left: -2560, top: 0, width: 2560, height: 1400 },
    { left: 0, top: 0, width: 1080, height: 1920 },
    { left: 0, top: 0, width: 1366, height: 728 },
  ];

  it("mọi cỡ màn hình, 4-8 cửa sổ: không tràn, không hẹp hơn mức Chrome cho phép, phủ kín hai mép", () => {
    for (const s of screens)
      for (let n = 4; n <= 8; n++) {
        const rects = tile(s, n);
        expect(rects).toHaveLength(n);
        for (const r of rects) {
          expect(r.width).toBeGreaterThanOrEqual(MIN_WINDOW_WIDTH);
          expect(r.left).toBeGreaterThanOrEqual(s.left);
          expect(r.top).toBeGreaterThanOrEqual(s.top);
          expect(r.left + r.width).toBeLessThanOrEqual(s.left + s.width);
          expect(r.top + r.height).toBeLessThanOrEqual(s.top + s.height);
        }
        expect(Math.max(...rects.map((r) => r.left + r.width))).toBe(
          s.left + s.width,
        );
        expect(Math.max(...rects.map((r) => r.top + r.height))).toBe(
          s.top + s.height,
        );
        expect(new Set(rects.map((r) => `${r.left},${r.top}`)).size).toBe(n);
      }
  });

  it("màn hình Full HD: 4 cửa sổ là 2x2, 8 cửa sổ là 4x2", () => {
    const grid = (n: number) => {
      const rects = tile(fullHd, n);
      return [
        new Set(rects.map((r) => r.left)).size,
        new Set(rects.map((r) => r.top)).size,
      ];
    };
    expect(grid(4)).toEqual([2, 2]);
    expect(grid(8)).toEqual([4, 2]);
  });
});

describe("F-010/AC-02: luôn dùng Chrome ổn định mới nhất", () => {
  function store(o: {
    latest: string | Error;
    have: string[];
    installError?: Error;
  }) {
    const have = [...o.have];
    const s: ChromeStore = {
      latest: async () => {
        if (o.latest instanceof Error) throw o.latest;
        return o.latest;
      },
      installed: async () =>
        have.map((version) => ({ version, executablePath: `/c/${version}` })),
      install: vi.fn(async (version: string) => {
        if (o.installError) throw o.installError;
        have.unshift(version);
        return `/c/${version}`;
      }),
      remove: vi.fn(async (version: string) => {
        have.splice(have.indexOf(version), 1);
      }),
      cleanPartial: vi.fn(),
    };
    return { s, have };
  }

  it("có bản mới thì tải; đã có đúng bản thì không tải lại", async () => {
    const a = store({ latest: "159.0", have: ["158.0"] });
    expect(await ensureLatestChrome(a.s, () => {})).toEqual({
      version: "159.0",
      executablePath: "/c/159.0",
    });
    const b = store({ latest: "159.0", have: ["159.0"] });
    await ensureLatestChrome(b.s, () => {});
    expect(b.s.install).not.toHaveBeenCalled();
  });

  it("mất mạng: dùng bản mới nhất đã tải và cảnh báo; chưa có bản nào thì báo lỗi", async () => {
    const log = vi.fn();
    const down = new Error("mất mạng");
    const a = store({ latest: down, have: ["159.0", "158.0"] });
    expect((await ensureLatestChrome(a.s, log)).version).toBe("159.0");
    expect(log.mock.calls.flat().join()).toMatch(/CẢNH BÁO.*159\.0/);
    const b = store({ latest: "160.0", have: ["159.0"], installError: down });
    expect((await ensureLatestChrome(b.s, log)).version).toBe("159.0");
    const c = store({ latest: down, have: [] });
    await expect(ensureLatestChrome(c.s, log)).rejects.toThrow("mất mạng");
  });

  it("xoá bản cũ, giữ bản đang dùng; xoá không được thì báo và đi tiếp", async () => {
    const a = store({ latest: "159.0", have: ["159.0", "158.0", "157.0"] });
    await removeOldChrome(a.s, "159.0", () => {});
    expect(a.have).toEqual(["159.0"]);
    expect(a.s.cleanPartial).toHaveBeenCalledOnce();
    const b = store({ latest: "159.0", have: ["159.0", "158.0"] });
    b.s.remove = async () => {
      throw new Error("đang bị khoá");
    };
    const log = vi.fn();
    await removeOldChrome(b.s, "159.0", log);
    expect(log).toHaveBeenCalledOnce();
  });

  it("dọn thư mục tải dở, không đụng bản đã cài", () => {
    const dir = mkdtempSync(join(tmpdir(), "xw-chrome-"));
    const at = (name: string) => join(dir, "chrome", name);
    mkdirSync(at(".install-tmp-abc"), { recursive: true });
    mkdirSync(at("linux-159.0"));
    chromeStore(dir).cleanPartial();
    expect(existsSync(at(".install-tmp-abc"))).toBe(false);
    expect(existsSync(at("linux-159.0"))).toBe(true);
  });

  it("tải bị đứng thì báo lỗi; còn tiến triển thì chờ tiếp", async () => {
    vi.useFakeTimers();
    try {
      const stuck = withStallTimeout(100, "đứng", () => new Promise(() => {}));
      const failed = expect(stuck).rejects.toThrow("đứng");
      await vi.advanceTimersByTimeAsync(100);
      await failed;
      const slow = withStallTimeout(100, "đứng", async (alive) => {
        for (let i = 0; i < 5; i++) {
          await new Promise((r) => setTimeout(r, 80));
          alive();
        }
        return "xong";
      });
      await vi.advanceTimersByTimeAsync(400);
      expect(await slow).toBe("xong");
    } finally {
      vi.useRealTimers();
    }
  });

  it("tệp tuỳ chọn rỗng hoặc hỏng không làm Companion chết khi khởi động", () => {
    const dir = mkdtempSync(join(tmpdir(), "xw-companion-"));
    const file = join(dir, "Default", "Preferences");
    mkdirSync(join(dir, "Default"));
    for (const broken of ["", "{", "null", "3"]) {
      writeFileSync(file, broken);
      preparePreferences(dir, 50);
      expect(
        JSON.parse(readFileSync(file, "utf-8")).partition.default_zoom_level.x,
      ).toBeLessThan(0);
    }
  });

  it("ghi zoom mặc định theo thang của Chrome, giữ tuỳ chọn khác của hồ sơ", () => {
    const dir = mkdtempSync(join(tmpdir(), "xw-companion-"));
    preparePreferences(dir, 50);
    const file = join(dir, "Default", "Preferences");
    const read = () => JSON.parse(readFileSync(file, "utf-8"));
    expect(1.2 ** read().partition.default_zoom_level.x).toBeCloseTo(0.5);
    writeFileSync(
      file,
      JSON.stringify({
        a: 1,
        partition: { per_host_zoom_levels: { x: {} } },
      }),
    );
    preparePreferences(dir, 100);
    expect(read()).toMatchObject({
      a: 1,
      credentials_enable_service: false,
      partition: { default_zoom_level: { x: 0 }, per_host_zoom_levels: {} },
    });
  });
});

describe("F-010/AC-03: nhịp ngẫu nhiên có biên", () => {
  const range = { min: 45_000, max: 480_000 };

  it("khoảng nghỉ nằm trong biên, không đều, lệch phải, không dồn ở biên", () => {
    const xs = sample(4_000, (r) => humanInterval(r, range));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(range.min);
    expect(Math.max(...xs)).toBeLessThanOrEqual(range.max);
    const sorted = [...xs].sort((a, b) => a - b);
    const median = sorted[2_000]!;
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    // Trung vị gần trung bình nhân của hai biên; trung bình cao hơn trung vị vì thỉnh thoảng có khoảng dài.
    expect(median / Math.sqrt(range.min * range.max)).toBeCloseTo(1, 1);
    expect(mean).toBeGreaterThan(median * 1.05);
    expect(new Set(xs).size).toBeGreaterThan(3_900);
    expect(xs.filter((x) => x === range.min || x === range.max)).toEqual([]);
  });

  it("biên trùng nhau trả đúng biên; nguồn ngẫu nhiên kẹt một giá trị vẫn trong biên", () => {
    expect(humanInterval(seeded(1), { min: 5, max: 5 })).toBe(5);
    for (const v of [0, 0.5, 0.999999]) {
      const x = humanInterval(() => v, range);
      expect(x).toBeGreaterThanOrEqual(range.min);
      expect(x).toBeLessThanOrEqual(range.max);
    }
  });

  it("đọc lâu hơn khi chữ dài hơn, có trần, chữ rỗng vẫn có liếc mắt; tốc độ trong khoảng người thật", () => {
    const avg = (text: string) =>
      sample(300, (r) => readMs(r, { wpm: READ_WPM.mean }, text)).reduce(
        (a, b) => a + b,
      ) / 300;
    expect(avg("một ".repeat(60))).toBeGreaterThan(avg("một hai ba") * 3);
    expect(avg("")).toBeGreaterThanOrEqual(400);
    expect(
      Math.max(
        ...sample(50, (r) =>
          readMs(r, { wpm: READ_WPM.min }, "x ".repeat(9_999)),
        ),
      ),
    ).toBeLessThanOrEqual(45_000);
    for (const w of sample(500, (r) => createPersona(r).wpm)) {
      expect(w).toBeGreaterThanOrEqual(READ_WPM.min);
      expect(w).toBeLessThanOrEqual(READ_WPM.max);
    }
    for (const b of sample(100, breakMs)) {
      expect(b).toBeGreaterThanOrEqual(5 * 60_000);
      expect(b).toBeLessThanOrEqual(10 * 60_000);
    }
  });

  it("giờ làm: trong giờ là 0, đúng giờ kết thúc là nghỉ, ca qua nửa đêm, không đặt giờ thì luôn làm", () => {
    const rng = () => 0;
    const at = (h: number, m: number) => new Date(2026, 11, 24, h, m);
    const day = { start: 8 * 60, end: 18 * 60 };
    const night = { start: 22 * 60, end: 6 * 60 };
    const HOUR = 3_600_000;
    expect(msUntilWork(rng, at(3, 0), null)).toBe(0);
    expect(msUntilWork(rng, at(8, 0), day)).toBe(0);
    expect(msUntilWork(rng, at(17, 59), day)).toBe(0);
    expect(msUntilWork(rng, at(18, 0), day)).toBe(14 * HOUR);
    expect(msUntilWork(rng, at(7, 0), day)).toBe(HOUR);
    expect(msUntilWork(rng, at(23, 0), night)).toBe(0);
    expect(msUntilWork(rng, at(5, 59), night)).toBe(0);
    expect(msUntilWork(rng, at(6, 0), night)).toBe(16 * HOUR);
  });

  it("đường chuột tới đúng đích, đi nhiều bước và cong", () => {
    const path = mousePath(seeded(3), { x: 0, y: 0 }, { x: 400, y: 0 });
    expect(path.at(-1)).toEqual({ x: 400, y: 0 });
    expect(path.length).toBeGreaterThan(10);
    expect(path.some((p) => Math.abs(p.y) > 1)).toBe(true);
    expect(mousePath(seeded(3), { x: 5, y: 5 }, { x: 5, y: 5 })).toEqual([
      { x: 5, y: 5 },
    ]);
  });
});

describe("F-010/AC-04: agent chỉ bấm được thứ trong danh sách cho phép", () => {
  const button = (name: string) => ({ tag: "BUTTON", name, href: null });

  it("mọi nút của ứng dụng ngoài Nhờ AI gợi ý nháp và Đồng bộ đều bị từ chối", () => {
    expect(mayClick(button(PROPOSE_BUTTON), WS)).toBe(true);
    expect(mayClick(button("Đồng bộ Trang Một"), WS)).toBe(true);
    for (const name of [
      "Yêu cầu gửi",
      "Bỏ nháp",
      "Lưu nháp",
      "Huỷ gửi",
      "Tin đã được gửi",
      "Đánh dấu đã xử lý: tin của A",
      "Đăng / hẹn giờ",
      "Đăng xuất",
      "Xoá",
      "",
      "Đồng bộ",
      `${PROPOSE_BUTTON} rồi gửi`,
    ])
      expect(mayClick(button(name), WS), name).toBe(false);
    expect(
      mayClick({ tag: "INPUT", name: PROPOSE_BUTTON, href: null }, WS),
    ).toBe(false);
  });

  it("chỉ theo liên kết trong đúng workspace", () => {
    const link = (href: string | null) => ({ tag: "A", name: "x", href });
    expect(mayClick(link(`${WS}/inbox?status=open`), WS)).toBe(true);
    for (const href of [
      null,
      "https://www.facebook.com/",
      "https://may-chu.example.com/app/account",
      `${WS}-khac/inbox`,
      `https://khac.example.com${new URL(WS).pathname}`,
      `${WS}/../../account`,
      "javascript:alert(1)",
      "không phải địa chỉ",
    ])
      expect(mayClick(link(href), WS), String(href)).toBe(false);
    expect(insideWorkspace(WS, WS)).toBe(true);
  });

  it("nhãn trong danh sách còn khớp với giao diện thật của ứng dụng", () => {
    const app = (f: string) =>
      readFileSync(`app/app/[workspaceId]/${f}`, "utf-8");
    expect(app("conversations/[conversationId]/forms.tsx")).toContain(
      `"${PROPOSE_BUTTON}"`,
    );
    expect(app("inbox/sync-button.tsx")).toContain("`Đồng bộ ${name}`");
    expect(app("conversations/[conversationId]/forms.tsx")).toContain(
      "`Nháp (phiên bản ${",
    );
    expect(app("conversations/[conversationId]/page.tsx")).toContain(
      "Cần xem trước khi trả lời",
    );
    expect(NEEDS_HUMAN_LABEL.no_pending_incoming).toContain(NOTHING_WAITING);
    expect(app("conversations/page.tsx")).toContain(
      'aria-label="Danh sách hội thoại"',
    );
    expect(app("conversations/page.tsx")).toContain("Tải thêm");
    expect(app("inbox/page.tsx")).toContain('aria-label="Danh sách tin"');
    expect(app("inbox/page.tsx")).toContain('aria-label="Bộ lọc hộp thư"');
    expect(app("posts/page.tsx")).toContain('aria-label="Danh sách bài đăng"');
  });
});

describe("F-010/AC-05: tạm dừng và tiếp quản", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("đang chờ mà bị tạm dừng thì ngắt ngay; mọi bước sau bị chặn tới khi chạy tiếp", async () => {
    const c = new Control();
    const waiting = c.wait(60_000);
    c.pause("takeover");
    await expect(waiting).rejects.toThrow(Interrupted);
    expect(() => c.check()).toThrow(Interrupted);
    await expect(c.wait(1)).rejects.toThrow(Interrupted);
    let active = false;
    const resumed = c.untilActive().then(() => (active = true));
    await Promise.resolve();
    expect(active).toBe(false);
    c.resume();
    await resumed;
    expect(() => c.check()).not.toThrow();
  });

  it("dừng hẳn thì thoát cả khi đang tạm dừng và không bật lại được", async () => {
    const c = new Control();
    c.pause("user");
    const idle = c.untilActive();
    c.stop();
    await idle;
    c.resume();
    expect(c.stopped).toBe(true);
    expect(() => c.check()).toThrow(Interrupted);
  });

  it("tạm dừng rồi chạy tiếp giữa lượt: lượt cũ vẫn phải bỏ, kể cả khi đang chờ trình duyệt", async () => {
    const c = new Control();
    const waiting = c.race(new Promise(() => {}));
    c.pause("user");
    c.resume();
    await expect(waiting).rejects.toThrow(Interrupted);
    expect(() => c.check()).toThrow(Interrupted);
    await c.untilActive();
    expect(() => c.check()).not.toThrow();
    expect(await c.race(Promise.resolve(7))).toBe(7);
  });

  it("thôi chờ khi được phép dù vẫn đang tạm dừng", async () => {
    const c = new Control();
    c.pause("error");
    await c.untilActive(() => true);
    expect(c.paused).toBe("error");
  });

  it("chờ đủ thời gian thì đi tiếp", async () => {
    vi.useFakeTimers();
    const c = new Control();
    let done = false;
    void c.wait(1_000).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });
});

describe("F-010/AC-06 (ca lỗi): tham số sai bị từ chối trước khi mở Chrome", () => {
  const parse = (...args: string[]) =>
    parseConfig(["--url", WS, "--no-proxy", ...args]);

  it("mặc định: 4 cửa sổ, zoom 50%, nghỉ 45 giây đến 8 phút", () => {
    expect(parse()).toEqual({
      workspaceUrl: WS,
      roles: ["replies", "inbox", "replies", "posts"],
      zoomPercent: 50,
      restMs: { min: 45_000, max: 480_000 },
      hours: null,
      maxCycles: null,
      proxy: null,
    });
    expect(parse("--windows", "8").roles).toHaveLength(8);
    expect(parse("--url", `${WS}/inbox?x=1`).workspaceUrl).toBe(WS);
    expect(parse("--hours", "22:00-06:30").hours).toEqual({
      start: 1_320,
      end: 390,
    });
  });

  it.each([
    [["--windows", "3"]],
    [["--windows", "9"]],
    [["--windows", "4.5"]],
    [["--zoom", "0"]],
    [["--zoom", "abc"]],
    [["--rest", "8m-45s"]],
    [["--rest", "1s-8m"]],
    [["--rest", "45s"]],
    [["--hours", "25:00-26:00"]],
    [["--hours", "08:00-08:00"]],
    [["--hours", ""]],
    [["--roles", "replies"]],
    [["--roles", "replies,inbox,posts,send"]],
    [["--la", "x"]],
  ])("từ chối %j", (args) => {
    expect(() => parse(...args)).toThrow(ConfigError);
  });

  it.each([
    [[]],
    [["--url", "khong-phai-url"]],
    [["--url", "https://www.facebook.com/messages"]],
    [["--url", "https://may-chu.example.com/app"]],
    [["--url", WS.replace("https:", "http:")]],
  ])("từ chối địa chỉ %j", (args) => {
    expect(() => parseConfig(["--no-proxy", ...args])).toThrow(ConfigError);
  });
});

describe("F-011/AC-05: Companion mặc định bắt buộc proxy", () => {
  const parse = (args: string[], env = {}) =>
    parseConfig(["--url", WS, ...args], env).proxy;

  it("thiếu proxy thì từ chối chạy; tắt bằng --no-proxy; X-Workspace trên chính máy này thì không cần", () => {
    expect(() => parse([])).toThrow(/Chưa có proxy/);
    expect(parse(["--no-proxy"])).toBeNull();
    const local = WS.replace("https://may-chu.example.com", "http://localhost");
    expect(parseConfig(["--url", local]).proxy).toBeNull();
    const env = { XW_COMPANION_PROXY: "http://vpn.test:8888" };
    expect(() => parseConfig(["--url", local], env)).toThrow(/--no-proxy/);
    expect(
      parseConfig(["--url", local, "--proxy", "http://127.0.0.1:1"]).proxy,
    ).not.toBeNull();
  });

  it("nhận từ tham số hoặc biến môi trường, tách tài khoản khỏi địa chỉ; tham số thắng biến", () => {
    expect(parse(["--proxy", "socks5://10.0.0.1:1080"])).toEqual({
      server: "socks5://10.0.0.1:1080",
    });
    const env = { XW_COMPANION_PROXY: "http://u:p%40ss@vpn.test:8888" };
    expect(parse([], env)).toEqual({
      server: "http://vpn.test:8888",
      username: "u",
      password: "p@ss",
    });
    expect(parse(["--proxy", "http://khac:1"], env)?.server).toBe(
      "http://khac:1",
    );
    expect(parse(["--no-proxy"], env)).toBeNull();
  });

  it.each([
    "vpn:8888",
    "ftp://vpn:1",
    "http://vpn:1/x",
    "socks5://u:bi-mat@vpn:1",
    "http://u:bi-mat%@vpn:1",
  ])("từ chối %s và không in lại mật khẩu", (url) => {
    let message = "";
    try {
      parse(["--proxy", url]);
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      message = (e as Error).message;
    }
    expect(message).not.toBe("");
    expect(message).not.toContain("bi-mat");
  });

  it("vừa đặt vừa tắt là mâu thuẫn", () => {
    expect(() => parse(["--proxy", "http://vpn:1", "--no-proxy"])).toThrow(
      ConfigError,
    );
  });
});

describe("F-010/AC-07: các cửa sổ không giẫm chân nhau", () => {
  it("một hội thoại chỉ một cửa sổ giữ; nhả thì cửa sổ khác nhận được", () => {
    const s = new Shared();
    expect(s.claim("a", 1)).toBe(true);
    expect(s.claim("a", 1)).toBe(true);
    expect(s.claim("a", 2)).toBe(false);
    s.release(2);
    expect(s.claim("a", 2)).toBe(false);
    s.release(1);
    expect(s.claim("a", 2)).toBe(true);
  });

  it("mục đã xem chỉ xem lại khi nội dung đổi; trí nhớ có trần", () => {
    const s = new Shared();
    s.markSeen("a", "10:00");
    expect(s.isNew("a", "10:00")).toBe(false);
    expect(s.isNew("a", "10:05")).toBe(true);
    for (let i = 0; i < 5_000; i++) s.markSeen(`k${i}`, "");
    expect(s.isNew("a", "10:00")).toBe(true);
    expect(s.isNew("k4999", "")).toBe(false);
  });

  it("đồng bộ một tài khoản không dày hơn khoảng tối thiểu", () => {
    let now = 0;
    const s = new Shared(() => now);
    expect(s.takeSync("x", 100)).toBe(true);
    now = 99;
    expect(s.takeSync("x", 100)).toBe(false);
    expect(s.takeSync("y", 100)).toBe(true);
    now = 100;
    expect(s.takeSync("x", 100)).toBe(true);
  });

  it("phân biệt AI không dùng được cho cả workspace với một lần gọi hỏng", () => {
    for (const e of [
      new AiDisabledError(),
      new AiNotAllowedError(),
      new AiBudgetError(),
    ]) {
      expect(describeAskError(e)).toMatch(AI_UNAVAILABLE);
      expect(describeAskError(e)).not.toMatch(AI_CALL_FAILED);
    }
    for (const e of [
      new ModelError("model.timeout", "x"),
      new ModelError("model.http.500", "x"),
    ]) {
      expect(describeAskError(e)).toMatch(AI_CALL_FAILED);
      expect(describeAskError(e)).not.toMatch(AI_UNAVAILABLE);
    }
  });

  it("một hội thoại hỏng chỉ bị lùi giờ riêng, không khoá hội thoại khác; lỗi 3 lần thì để người", () => {
    let now = 0;
    const MIN = 60_000;
    const s = new Shared(() => now);
    expect(s.aiFailed("x")).toBe(false);
    expect(s.aiReady("x")).toBe(false);
    expect(s.aiReady("y")).toBe(true);
    expect(s.aiPausedUntil).toBe(0);
    s.aiWorked("y");
    now = 30 * MIN;
    expect(s.aiReady("x")).toBe(true);
    expect(s.aiFailed("x")).toBe(false);
    now = 60 * MIN;
    expect(s.aiReady("x")).toBe(false);
    now = 90 * MIN;
    expect(s.aiFailed("x")).toBe(true);
    expect(s.aiPausedUntil).toBe(0);
  });

  it("hai hội thoại khác nhau lỗi liên tiếp thì nghỉ AI chung", () => {
    const s = new Shared(() => 1_000);
    s.aiFailed("x");
    s.aiFailed("y");
    expect(s.aiPausedUntil).toBe(1_000 + 30 * 60_000);
  });

  it("AI hỏng chung nhiều giờ thì không hội thoại nào bị bỏ hẳn; sống lại là thử lại được", () => {
    let now = 0;
    const s = new Shared(() => now);
    for (; now < 8 * 3_600_000; now += 60_000)
      for (const key of ["x", "y"])
        if (!s.aiPaused && s.aiReady(key)) expect(s.aiFailed(key)).toBe(false);
    now += 60 * 60_000;
    expect(s.aiPaused).toBe(false);
    expect(s.aiReady("x") && s.aiReady("y")).toBe(true);
  });

  it("AI hỏng nhiều giờ mà khách nhắn thưa (cách nhau hơn 30 phút) thì vẫn nghỉ chung, không bỏ hội thoại nào", () => {
    let now = 0;
    const s = new Shared(() => now);
    const waiting: string[] = [];
    for (let minute = 0; minute < 360; minute++) {
      now = minute * 60_000;
      if (minute % 33 === 0) waiting.push(`khách ${minute}`);
      const key = s.aiPaused ? undefined : waiting.find((k) => s.aiReady(k));
      if (key !== undefined) expect(s.aiFailed(key)).toBe(false);
    }
  });

  it("hai hội thoại luôn hỏng không kìm các hội thoại khác, và cuối cùng được giao cho người", () => {
    let now = 0;
    const s = new Shared(() => now);
    const good = new Set(Array.from({ length: 10 }, (_, i) => `t${i}`));
    const bad = new Set(["h1", "h2"]);
    for (; now < 8 * 3_600_000; now += 2 * 60_000) {
      if (s.aiPaused) continue;
      // Hội thoại hỏng nằm đầu danh sách nên luôn được chọn trước.
      const key = [...bad, ...good].find((k) => s.aiReady(k));
      if (key === undefined) continue;
      if (good.delete(key)) s.aiWorked(key);
      else if (s.aiFailed(key)) bad.delete(key);
      if (now === 3 * 3_600_000) expect(good.size).toBe(0);
    }
    expect([...good, ...bad]).toEqual([]);
  });

  it("câu hỏi đăng nhập bị treo hoặc lỗi thì cửa sổ kế hỏi lại, không kẹt cả bộ", async () => {
    vi.useFakeTimers();
    try {
      const s = new Shared();
      const stuck = s.signedIn(() => new Promise(() => {}));
      await vi.advanceTimersByTimeAsync(8_000);
      expect(await stuck).toBe(false);
      expect(await s.signedIn(() => Promise.reject(new Error("x")))).toBe(
        false,
      );
      expect(await s.signedIn(async () => true)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("8 cửa sổ chờ đăng nhập chỉ hỏi máy chủ một lần mỗi 5 giây; lỗi mạng là chưa đăng nhập", async () => {
    let now = 0;
    const s = new Shared(() => now);
    const ask = vi.fn(async () => true);
    for (let i = 0; i < 8; i++) expect(await s.signedIn(ask)).toBe(true);
    expect(ask).toHaveBeenCalledOnce();
    now = 5_000;
    expect(await s.signedIn(() => Promise.reject(new Error("mạng")))).toBe(
      false,
    );
  });
});

describe("F-010/AC-08: nhớ tuỳ chọn và chỉ chạy một Companion", () => {
  const url = "https://may-chu.vn/app/00000000-0000-4000-8000-000000000001";
  const proxy = "http://may-proxy:8888";
  const first = ["--url", url, "--windows", "6", "--proxy", proxy];

  it("lần sau không gõ gì vẫn ra đúng cấu hình; điều gõ lần này thắng", () => {
    const saved = toRemember(first);
    expect(parseConfig(withSaved(saved, []))).toEqual(parseConfig(first));
    const again = parseConfig(withSaved(saved, ["--windows", "8"]));
    expect(again.roles).toHaveLength(8);
    expect(again.proxy).toEqual({ server: proxy });
  });

  it("vai đã nhớ bị bỏ khi đổi số cửa sổ, thay vì báo lỗi lệch số", () => {
    const saved = toRemember([
      ...first.slice(0, 2),
      "--no-proxy",
      "--roles",
      "posts,posts,posts,posts",
    ]);
    expect(
      parseConfig(withSaved(saved, ["--no-proxy", "--windows=5"])).roles,
    ).toHaveLength(5);
  });

  it("không nhớ mật khẩu proxy, không nhớ việc tắt proxy; chưa nêu lại thì vẫn bắt buộc proxy", () => {
    const secret = toRemember([
      "--url",
      url,
      "--proxy",
      "http://an:bi-mat@may-proxy:8888",
    ]);
    expect(JSON.stringify(secret)).not.toContain("bi-mat");
    const off = toRemember(["--url", url, "--no-proxy"]);
    expect(off.proxy).toBeUndefined();
    expect(() => parseConfig(withSaved(off, []))).toThrow("Chưa có proxy");
  });

  it("biến môi trường và --no-proxy thắng proxy đã nhớ", () => {
    const saved = toRemember(first);
    const env = { XW_COMPANION_PROXY: "http://khac:1" };
    expect(parseConfig(withSaved(saved, [], env), env).proxy).toEqual({
      server: "http://khac:1",
    });
    expect(parseConfig(withSaved(saved, ["--no-proxy"])).proxy).toBeNull();
  });

  it("chuyển sang X-Workspace trên chính máy này thì không kéo theo proxy đã nhớ", () => {
    const local =
      "http://localhost:3000/app/00000000-0000-4000-8000-000000000001";
    const merged = withSaved(toRemember(first), ["--url", local]);
    expect(parseConfig(merged).proxy).toBeNull();
  });

  it("tệp thiếu, hỏng hay có khoá lạ thì không làm chết chương trình", () => {
    const file = join(mkdtempSync(join(tmpdir(), "xw-set-")), "settings.json");
    expect(readSettings(file)).toEqual({});
    writeFileSync(file, "{hỏng");
    expect(readSettings(file)).toEqual({});
    writeFileSync(file, '{"url":5,"la":"x","zoom":"75"}');
    expect(readSettings(file)).toEqual({ zoom: "75" });
    writeSettings(file, { windows: "7" });
    expect(readSettings(file)).toEqual({ windows: "7" });
  });

  it("chạy lần hai thì nhờ lần một đưa cửa sổ lên; tắt rồi (kể cả tắt ngang) thì chạy lại được", async () => {
    const home = mkdtempSync(join(tmpdir(), "xw-one-"));
    const address = instanceAddress(home);
    // Tệp socket bỏ lại sau khi bị tắt ngang.
    writeFileSync(address, "");
    let shown = 0;
    const release = await claimInstance(address, () => shown++);
    expect(release).not.toBeNull();
    expect(await claimInstance(address, () => {})).toBeNull();
    await vi.waitFor(() => expect(shown).toBe(1));
    release!();
    const next = await claimInstance(address, () => {});
    expect(next).not.toBeNull();
    next!();
  });

  const local =
    "http://localhost:3000/app/00000000-0000-4000-8000-000000000002";

  it("proxy cục bộ đã nhớ còn nguyên khi gõ lại địa chỉ cục bộ", () => {
    const own = "http://127.0.0.1:7890";
    const saved = toRemember(["--url", local, "--proxy", own]);
    const merged = withSaved(saved, ["--url", local]);
    expect(parseConfig(merged).proxy).toEqual({ server: own });
  });

  it("chạy tại máy này hay tắt proxy một lần không xoá proxy đã nhớ", () => {
    const saved = toRemember(first);
    const off = toRemember(withSaved(saved, ["--no-proxy"]), saved);
    expect(off.proxy).toBe(proxy);
    const here = toRemember(withSaved(saved, ["--url", local]), saved);
    expect(here.proxy).toBe(proxy);
    // Lần sau không gõ gì: địa chỉ cục bộ đã nhớ không kéo theo proxy của máy khác.
    expect(parseConfig(withSaved(here, [])).proxy).toBeNull();
  });

  it("gõ số cửa sổ mặc định không làm mất vai đã nhớ", () => {
    const roles = "posts,posts,posts,posts";
    const saved = toRemember(["--url", local, "--roles", roles]);
    expect(
      parseConfig(withSaved(saved, ["--windows", "4"])).roles.join(","),
    ).toBe(roles);
  });

  it("không ghi mật khẩu, tham số hay mảnh neo của địa chỉ workspace ra đĩa", () => {
    const saved = toRemember([
      "--url",
      "https://an:bi-mat@may-chu.vn/app/x?token=kin#neo",
    ]);
    expect(saved.url).toBe("https://may-chu.vn/app/x");
  });

  it("proxy rỗng không làm chết chương trình", () => {
    expect(() => toRemember(["--url", local, "--proxy="])).not.toThrow();
  });

  it("hai bản khởi động cùng lúc thì đúng một bản giữ chỗ", async () => {
    const address = instanceAddress(mkdtempSync(join(tmpdir(), "xw-two-")));
    const claims = await Promise.all([
      claimInstance(address, () => {}),
      claimInstance(address, () => {}),
    ]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    claims.forEach((release) => release?.());
  });

  it("đường dẫn quá dài cho socket thì bỏ kênh gọi cửa sổ, không chặn khởi động", async () => {
    const address = instanceAddress(`/home/${"a".repeat(120)}`, "linux");
    expect(await claimInstance(address, () => {})).not.toBeNull();
    expect(await claimInstance(address, () => {})).not.toBeNull();
    expect(existsSync(address)).toBe(false);
  });

  const remote = "https://may-chu.vn/app/00000000-0000-4000-8000-000000000001";
  const tunnel = "http://127.0.0.1:7890";

  it("proxy cục bộ đặt cho máy chủ xa không tự đi theo sang X-Workspace trên máy này", () => {
    const saved = toRemember(["--url", remote, "--proxy", tunnel]);
    const merged = withSaved(saved, ["--url", local]);
    expect(parseConfig(merged).proxy).toBeNull();
    // Gác lại chứ không quên: lần chạy trống ở máy cục bộ vẫn nối thẳng, quay về máy chủ thì có lại.
    const here = toRemember(merged, saved);
    expect(parseConfig(withSaved(here, [])).proxy).toBeNull();
    const back = withSaved(here, ["--url", remote]);
    expect(parseConfig(back).proxy).toEqual({ server: tunnel });
  });

  it("tệp cũ không ghi proxy dùng ở đâu thì không kéo proxy sang máy này, và vẫn chạy được", () => {
    for (const old of [
      { url: local, proxy },
      { url: local, proxy: tunnel },
      // Bản trước ghi ra khi người dùng thêm --no-proxy một lần.
      { url: local, proxy, proxyFor: "local" },
    ]) {
      expect(parseConfig(withSaved(old, [])).proxy).toBeNull();
      // Gác lại chứ không quên, kể cả sau nhiều lần chạy tại máy này.
      const here = toRemember(withSaved(old, []), old);
      expect(parseConfig(withSaved(here, [])).proxy).toBeNull();
      expect(here.proxy).toBe(old.proxy);
    }
  });

  it("đã chuyển sang biến môi trường có mật khẩu thì proxy cũ không quay lại", () => {
    const saved = toRemember(first);
    const env = { XW_COMPANION_PROXY: "http://an:bi-mat@khac:1" };
    const next = toRemember(withSaved(saved, [], env), saved, env);
    expect(next.proxy).toBeUndefined();
    expect(JSON.stringify(next)).not.toContain("bi-mat");
  });

  const run = (home: string, args: string[]) =>
    new Promise<{ code: number; out: string }>((resolve) => {
      execFile(
        process.execPath,
        ["companion/main.ts", ...args],
        { env: { ...process.env, HOME: home, XW_COMPANION_PROXY: "" } },
        (error, stdout, stderr) =>
          resolve({ code: error ? 1 : 0, out: stdout + stderr }),
      );
    });
  const dataDir = (home: string) => join(home, ".x-workspace", "companion");

  it("AUD-CODE-058 chuyển cấu hình cũ sang hai đích mà không lẫn đường hầm", () => {
    const legacy = { url: local, proxy: tunnel, proxyFor: "local" };
    const next = toRemember(withSaved(legacy, first), legacy);
    expect(parseConfig(withSaved(next, ["--url", local])).proxy).toEqual({
      server: tunnel,
    });
    const env = { XW_COMPANION_PROXY: "http://user:pw@proxy:8080" };
    const changed = toRemember(withSaved(next, [], env), next, env);
    expect(JSON.stringify(changed)).not.toContain("pw");
    expect(changed.proxy).toBeUndefined();
    expect(parseConfig(withSaved(changed, ["--url", local])).proxy).toEqual({
      server: tunnel,
    });
  });

  it("AUD-CODE-058 giữ riêng proxy cục bộ và máy chủ qua nhiều lần đổi đích", () => {
    const saved = toRemember(["--url", local, "--proxy", tunnel]);
    expect(() => parseConfig(withSaved(saved, ["--url", remote]))).toThrow(
      /Chưa có proxy/,
    );
    const away = toRemember(withSaved(saved, first), saved);
    const file = join(
      mkdtempSync(join(tmpdir(), "xw-proxy-")),
      "settings.json",
    );
    writeSettings(file, away);
    const back = withSaved(readSettings(file), ["--url", local]);
    expect(parseConfig(back).proxy).toEqual({ server: tunnel });
    const again = toRemember(back, away);
    expect(parseConfig(withSaved(again, ["--url", remote])).proxy).toEqual({
      server: proxy,
    });
  });

  it("AUD-CODE-060 biến môi trường không lưu ra đĩa và proxy cũ không tự quay lại", () => {
    const saved = toRemember(first);
    const env = { XW_COMPANION_PROXY: "http://moi:8888" };
    const next = toRemember(withSaved(saved, [], env), saved, env);
    expect(JSON.stringify(next)).not.toContain("moi");
    expect(() => parseConfig(withSaved(next, []))).toThrow(/Chưa có proxy/);
    const once = toRemember(withSaved(saved, ["--no-proxy"], env), saved, env);
    expect(once.proxy).toBe(proxy);
  });

  it("AUD-CODE-059 báo chưa quên khi --reset kèm cấu hình sai", async () => {
    const home = mkdtempSync(join(tmpdir(), "xw-reset-"));
    mkdirSync(dataDir(home), { recursive: true });
    const file = join(dataDir(home), "settings.json");
    writeSettings(file, { url });
    const result = await run(home, [
      "--reset",
      "--url",
      local,
      "--windows",
      "0",
    ]);
    expect(result.code).toBe(1);
    expect(result.out).toContain("Chưa quên");
    expect(readSettings(file)).toEqual({ url });
  });

  it("--reset gõ một mình vẫn quên hết và báo xong", async () => {
    const home = mkdtempSync(join(tmpdir(), "xw-rs-"));
    mkdirSync(dataDir(home), { recursive: true });
    const file = join(dataDir(home), "settings.json");
    writeSettings(file, { url });
    const result = await run(home, ["--reset"]);
    expect(result).toMatchObject({ code: 0 });
    expect(result.out).toContain("Đã quên");
    expect(existsSync(file)).toBe(false);
  });

  it("--reset kèm tuỳ chọn khi đang có bản chạy thì không mất điều đã nhớ", async () => {
    const home = mkdtempSync(join(tmpdir(), "xw-rk-"));
    mkdirSync(dataDir(home), { recursive: true });
    const file = join(dataDir(home), "settings.json");
    writeSettings(file, { url });
    const release = await claimInstance(
      instanceAddress(dataDir(home)),
      () => {},
    );
    const result = await run(home, ["--reset", "--url", local]);
    release!();
    expect(result.out).toContain("đang chạy rồi");
    expect(readSettings(file)).toEqual({ url });
  });

  it("thoát bình thường thì không để lại socket", async () => {
    const home = mkdtempSync(join(tmpdir(), "xw-ex-"));
    // Thiếu proxy: dừng ngay sau khi đã giữ chỗ.
    const result = await run(home, ["--url", url]);
    expect(result.code).toBe(1);
    expect(existsSync(instanceAddress(dataDir(home)))).toBe(false);
  });

  it("đang chạy thì lần sau gọi cửa sổ lên, kể cả khi thiếu tuỳ chọn không được nhớ", async () => {
    const home = mkdtempSync(join(tmpdir(), "xw-up-"));
    mkdirSync(dataDir(home), { recursive: true });
    // Như sau khi bản đang chạy được mở bằng --no-proxy: proxy không được nhớ.
    writeSettings(join(dataDir(home), "settings.json"), { url });
    let shown = 0;
    const release = await claimInstance(
      instanceAddress(dataDir(home)),
      () => shown++,
    );
    try {
      const result = await run(home, []);
      expect(result.out).toContain("đang chạy rồi");
      expect(result.code).toBe(0);
      await vi.waitFor(() => expect(shown).toBe(1));
    } finally {
      release!();
    }
  });

  it("AUD-CODE-049 trên Windows tín hiệu nằm trong hồ sơ, không dùng pipe", () => {
    const address = instanceAddress("C:\\Users\\A", "win32");
    expect(address).toBe(join("C:\\Users\\A", "control.windows"));
    expect(address.toLowerCase()).toBe(
      instanceAddress("c:\\users\\a", "win32").toLowerCase(),
    );
  });
});
