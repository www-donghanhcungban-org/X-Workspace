import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { type AddressInfo, connect } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
  type AuthConfig,
  type AuthDeps,
  clientKey,
  createHandler,
  loadConfig,
  MAX_RATE_KEYS,
  POPUP_SCRIPT,
  RateLimiter,
  readCookie,
  sameState,
} from "../src/auth/proxy.ts";

const ENV = {
  OAUTH_CLIENT_ID: "client-id-thu",
  OAUTH_CLIENT_SECRET: "gia-tri-thu",
  SITE_ORIGIN: "https://site.example.org",
  ADMIN_USERS: "BienTap, quan-tri",
};

interface GitHubFake {
  token?: string | null;
  tokenStatus?: number;
  user?: Record<string, unknown>;
  userStatus?: number;
  fail?: boolean;
}

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((r) => s.close(r))));
});

// Proxy chạy trên cổng thật; GitHub là fetch giả ghi lại lời gọi.
async function proxy(fake: GitHubFake = {}, env: Record<string, string> = {}) {
  const calls: string[] = [];
  let n = 0;
  let clock = 0;
  const deps: AuthDeps = {
    now: () => clock,
    newState: () => `state-${++n}`,
    fetch: async (input) => {
      const url = String(input);
      calls.push(url);
      if (fake.fail) throw new Error("mạng hỏng");
      if (url.includes("access_token")) {
        const token = fake.token === undefined ? "gho_thu" : fake.token;
        return Response.json(token === null ? { error: "bad_verification_code" } : { access_token: token }, {
          status: fake.tokenStatus ?? 200,
        });
      }
      return Response.json(fake.user ?? { login: "bientap", two_factor_authentication: true }, {
        status: fake.userStatus ?? 200,
      });
    },
  };
  const config: AuthConfig = loadConfig({ ...ENV, ...env });
  // Một handler cho cả server (bộ đếm tần suất dùng chung) như khi chạy thật.
  const handler = createHandler(config, deps);
  const server = createServer((req, res) => void handler(req, res));
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const get = (path: string, headers: Record<string, string> = {}) =>
    fetch(`${base}${path}`, { redirect: "manual", headers });
  return { get, calls, base, tick: (ms: number) => (clock += ms) };
}

const cookieFor = (state: string) => ({ cookie: `__Host-decap_state=${state}` });
const dataMessage = (html: string) =>
  /data-message="([^"]*)"/
    .exec(html)?.[1]
    ?.replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");

describe("cấu hình proxy", () => {
  it("thiếu biến bắt buộc hoặc giá trị sai → không khởi động", () => {
    for (const name of Object.keys(ENV)) {
      expect(() => loadConfig({ ...ENV, [name]: " " }), name).toThrow(name);
    }
    expect(() => loadConfig({ ...ENV, ADMIN_USERS: " , " })).toThrow("ADMIN_USERS rỗng");
    expect(() => loadConfig({ ...ENV, SITE_ORIGIN: "https://site.example.org/admin" })).toThrow("origin");
    expect(() => loadConfig({ ...ENV, AUTH_RATE_LIMIT: "0" })).toThrow("AUTH_RATE_LIMIT");
    expect(() => loadConfig({ ...ENV, AUTH_RATE_LIMIT: "1.5" })).toThrow("AUTH_RATE_LIMIT");
  });

  it("chuẩn hoá danh sách admin và origin", () => {
    const c = loadConfig({ ...ENV, SITE_ORIGIN: "https://site.example.org/" });
    expect([...c.admins]).toEqual(["bientap", "quan-tri"]);
    expect(c.siteOrigin).toBe("https://site.example.org");
    expect(c.rateLimit).toBe(10);
    expect(c.trustProxy).toBe(false);
  });
});

describe("/auth", () => {
  it("chuyển tới GitHub với state ngẫu nhiên và cookie __Host- HttpOnly Secure SameSite=Lax", async () => {
    const { get } = await proxy();
    const res = await get("/auth?provider=github&scope=repo");
    expect(res.status).toBe(302);
    const location = new URL(res.headers.get("location") ?? "");
    expect(location.origin + location.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(location.searchParams.get("client_id")).toBe("client-id-thu");
    expect(location.searchParams.get("scope")).toBe("repo read:user");
    expect(location.searchParams.get("state")).toBe("state-1");
    expect(res.headers.get("set-cookie")).toBe(
      "__Host-decap_state=state-1; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax",
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("chỉ GET; đường lạ 404", async () => {
    const { base, get } = await proxy();
    const post = await fetch(`${base}/auth`, { method: "POST" });
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toBe("GET");
    expect((await get("/admin")).status).toBe(404);
  });
});

describe("/callback: CSRF (SEC-WEB-007)", () => {
  it("thiếu cookie, lệch state, thiếu state hoặc thiếu code → 403 và không gọi GitHub", async () => {
    const { get, calls } = await proxy();
    const cases: [string, Record<string, string>][] = [
      ["/callback?code=c&state=state-1", {}],
      ["/callback?code=c&state=state-1", cookieFor("state-2")],
      ["/callback?code=c&state=state-1", cookieFor("state-1x")],
      ["/callback?code=c", cookieFor("state-1")],
      ["/callback?state=state-1", cookieFor("state-1")],
      ["/callback?code=c&state=", { cookie: "__Host-decap_state=" }],
    ];
    for (const [path, headers] of cases) {
      const res = await get(path, headers);
      expect(res.status, `${path} ${JSON.stringify(headers)}`).toBe(403);
      expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
    }
    expect(calls).toEqual([]);
  });
});

describe("/callback: phân quyền và MFA", () => {
  it("admin đã bật 2FA → trang trả token chỉ cho đúng SITE_ORIGIN", async () => {
    const { get, calls } = await proxy();
    const res = await get("/callback?code=c&state=state-1", cookieFor("state-1"));
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(dataMessage(html)).toBe('authorization:github:success:{"token":"gho_thu","provider":"github"}');
    expect(html).toContain('data-origin="https://site.example.org"');
    expect(html).not.toContain('"*"');
    expect(calls).toEqual(["https://github.com/login/oauth/access_token", "https://api.github.com/user"]);
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("CSP của trang chỉ cho đúng script tĩnh bằng hash", async () => {
    const { get } = await proxy();
    const res = await get("/callback?code=c&state=state-1", cookieFor("state-1"));
    const hash = createHash("sha256").update(POPUP_SCRIPT).digest("base64");
    expect(res.headers.get("content-security-policy")).toContain(`script-src 'sha256-${hash}'`);
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(await res.text()).toContain(`<script>${POPUP_SCRIPT}</script>`);
    expect(POPUP_SCRIPT).toContain("event.origin !== origin");
  });

  const denied: [string, GitHubFake, number, string][] = [
    ["không trong ADMIN_USERS", { user: { login: "nguoi-la", two_factor_authentication: true } }, 403, "quyền"],
    ["chưa bật 2FA", { user: { login: "quan-tri", two_factor_authentication: false } }, 403, "hai yếu tố"],
    ["thiếu trường 2FA (token thiếu read:user)", { user: { login: "quan-tri" } }, 403, "hai yếu tố"],
    ["login không phải chuỗi", { user: { login: 1, two_factor_authentication: true } }, 403, "quyền"],
    ["GitHub /user lỗi", { userStatus: 401 }, 403, "quyền"],
    ["đổi code thất bại", { token: null }, 502, "mã xác thực"],
    ["đổi code HTTP lỗi", { tokenStatus: 500 }, 502, "mã xác thực"],
    ["token rỗng", { token: "" }, 502, "mã xác thực"],
    ["mạng tới GitHub hỏng", { fail: true }, 502, "git host"],
  ];
  for (const [name, fake, status, reason] of denied) {
    it(`từ chối: ${name}`, async () => {
      const { get } = await proxy(fake);
      const res = await get("/callback?code=c&state=state-1", cookieFor("state-1"));
      expect(res.status).toBe(status);
      const message = dataMessage(await res.text()) ?? "";
      expect(message.startsWith("authorization:github:error:")).toBe(true);
      expect(message).toContain(reason);
      expect(message).not.toContain("gho_thu");
    });
  }

  it("admin so không phân biệt hoa thường", async () => {
    const { get } = await proxy({ user: { login: "BIENTAP", two_factor_authentication: true } });
    expect((await get("/callback?code=c&state=state-1", cookieFor("state-1"))).status).toBe(200);
  });

  it("đồng thời: nhiều callback song song, mỗi cái chỉ khớp state của mình", async () => {
    const { get } = await proxy({}, { AUTH_RATE_LIMIT: "100" });
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        get(`/callback?code=c&state=s${i}`, cookieFor(i % 2 === 0 ? `s${i}` : `s${i + 1}`)).then((r) => r.status),
      ),
    );
    expect(results).toEqual(Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? 200 : 403)));
  });
});

describe("giới hạn tần suất đăng nhập", () => {
  it("vượt giới hạn trong cửa sổ → 429 kèm Retry-After; hết cửa sổ thì mở lại", async () => {
    const { get, tick } = await proxy({}, { AUTH_RATE_LIMIT: "3" });
    const burst = await Promise.all(Array.from({ length: 6 }, () => get("/auth").then((r) => r.status)));
    expect(burst.filter((s) => s === 302)).toHaveLength(3);
    expect(burst.filter((s) => s === 429)).toHaveLength(3);
    const blocked = await get("/callback?code=c&state=x", cookieFor("x"));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("60");
    tick(60_000);
    expect((await get("/auth")).status).toBe(302);
  });

  it("RateLimiter dọn khoá hết hạn khi bảng đầy", () => {
    const limiter = new RateLimiter(1, 1000);
    for (let i = 0; i < 10_000; i++) limiter.allow(`k${i}`, 0);
    expect(limiter.size).toBe(10_000);
    expect(limiter.allow("moi", 5000)).toBe(true);
    expect(limiter.size).toBe(1);
    expect(limiter.allow("moi", 5001)).toBe(false);
  });

  it("RateLimiter có trần số khoá: đầy thì đuổi khoá cũ nhất, khoá mới vẫn được nhận", () => {
    const limiter = new RateLimiter(2, 1000, 3);
    expect(limiter.allow("a", 0)).toBe(true);
    expect(limiter.allow("b", 1)).toBe(true);
    expect(limiter.allow("c", 2)).toBe(true);
    expect(limiter.allow("b", 3)).toBe(true);
    expect(limiter.allow("b", 4)).toBe(false); // b vượt giới hạn
    expect(limiter.allow("d", 5)).toBe(true); // đầy: đuổi "a" (cũ nhất), nhận "d"
    expect(limiter.size).toBe(3);
    expect(limiter.allow("b", 6)).toBe(false); // khoá còn trong bảng vẫn đếm tiếp
    expect(limiter.allow("a", 7)).toBe(true); // "a" bị đuổi: cửa sổ mới; đuổi "b"
    expect(limiter.size).toBe(3);
  });

  it("RateLimiter: tràn bảng bằng khoá lạ không khoá được người dùng hợp lệ", () => {
    const limiter = new RateLimiter(10, 60_000);
    for (let i = 0; i < 2 * MAX_RATE_KEYS; i++) limiter.allow(`lạ${i}`, 1);
    expect(limiter.size).toBe(MAX_RATE_KEYS);
    expect(limiter.allow("admin", 2)).toBe(true); // yêu cầu đầu của quản trị viên sau đợt tràn
    expect(limiter.allow("admin", 3)).toBe(true);
  });

  it("RateLimiter: đồng hồ lùi không giữ khoá quá hạn", () => {
    const limiter = new RateLimiter(1, 1000);
    expect(limiter.allow("a", 1000)).toBe(true);
    expect(limiter.allow("b", 0)).toBe(true); // đồng hồ lùi: "b" chèn sau "a" mà start nhỏ hơn
    expect(limiter.allow("b", 1)).toBe(false);
    expect(limiter.allow("b", 1500)).toBe(true); // "b" hết hạn dù "a" ở đầu bảng còn hạn
  });

  it("RateLimiter dọn khoá hết hạn theo thời gian, mỗi lần gọi chỉ tốn khấu hao O(1)", () => {
    const limiter = new RateLimiter(5, 1000);
    for (let i = 0; i < MAX_RATE_KEYS; i++) limiter.allow(`k${i}`, Math.floor(i / 20));
    expect(limiter.size).toBe(MAX_RATE_KEYS);
    expect(limiter.allow("moi", 1200)).toBe(true); // k0.. (start < 200) hết hạn, còn lại thì chưa
    expect(limiter.size < MAX_RATE_KEYS).toBe(true);
    expect(limiter.allow("k499", 1499)).toBe(true); // vẫn trong cửa sổ cũ của k499: đếm tiếp
    limiter.allow("khac", 100_000);
    expect(limiter.size).toBe(1);
    // Khoá hết hạn rồi quay lại: cửa sổ mới, đếm từ 1.
    const again = new RateLimiter(1, 1000);
    expect(again.allow("x", 0)).toBe(true);
    expect(again.allow("x", 1)).toBe(false);
    expect(again.allow("x", 1000)).toBe(true);
    expect(again.allow("x", 1001)).toBe(false);
  });

  it("đầy 10 000 khoá → khoá lạ vẫn được nhận, không quét cả bảng mỗi lần", () => {
    const limiter = new RateLimiter(1, 60_000);
    for (let i = 0; i < MAX_RATE_KEYS; i++) limiter.allow(`k${i}`, 0);
    const started = performance.now();
    for (let i = 0; i < 20_000; i++) expect(limiter.allow(`lạ${i}`, 1)).toBe(true);
    expect(limiter.size).toBe(MAX_RATE_KEYS);
    expect(performance.now() - started < 5_000).toBe(true); // bậc hai cũ: hàng chục giây
  });

  it("khoá theo X-Forwarded-For chỉ khi tin proxy, lấy địa chỉ cuối", () => {
    const req = (xff?: string) =>
      ({
        headers: xff === undefined ? {} : { "x-forwarded-for": xff },
        socket: { remoteAddress: "10.0.0.1" },
      }) as unknown as IncomingMessage;
    expect(clientKey(req("1.1.1.1, 2.2.2.2"), true)).toBe("2.2.2.2");
    expect(clientKey(req("1.1.1.1, 2.2.2.2"), false)).toBe("10.0.0.1");
    expect(clientKey(req(), true)).toBe("10.0.0.1");
    expect(clientKey(req(" , "), true)).toBe("10.0.0.1");
    expect(clientKey({ headers: {}, socket: {} } as unknown as IncomingMessage, false)).toBe("unknown");
  });
});

describe("địa chỉ yêu cầu lỗi", () => {
  // fetch() chuẩn hoá URL nên không gửi được `//[`; gửi dòng yêu cầu thô qua socket.
  const raw = (port: number, target: string) =>
    new Promise<string>((resolve, reject) => {
      const socket = connect(port, "127.0.0.1", () => {
        socket.write(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
      });
      let data = "";
      socket.on("data", (chunk) => {
        data += chunk;
      });
      socket.on("end", () => resolve(data));
      socket.on("error", reject);
    });

  it("`//[`, `http://[/auth`, `//%00`… → 400 hoặc 404 (không 5xx) và server còn sống", async () => {
    const { base, get } = await proxy();
    const port = Number(new URL(base).port);
    const malformed = ["//[", "http://[/auth", "//a%20b", "//%00", "//[::1"];
    for (const target of malformed) {
      const head = (await raw(port, target)).split("\r\n")[0] ?? "";
      expect(/^HTTP\/1\.1 (400|404) /.test(head), `${target} → ${head}`).toBe(true);
    }
    expect((await raw(port, "//[")).split("\r\n")[0]).toContain("400");
    expect((await get("/auth")).status).toBe(302); // còn sống sau chuỗi yêu cầu lỗi
  });
});

describe("tiện ích", () => {
  it("readCookie và sameState", () => {
    expect(readCookie("a=1; __Host-decap_state=xyz; b=2", "__Host-decap_state")).toBe("xyz");
    expect(readCookie(undefined, "a")).toBeNull();
    expect(readCookie("=x; a", "a")).toBeNull();
    expect(sameState("abc", "abc")).toBe(true);
    expect(sameState("abc", "abd")).toBe(false);
    expect(sameState("abc", "abcd")).toBe(false);
    expect(sameState(null, "a")).toBe(false);
    expect(sameState("a", null)).toBe(false);
  });
});
