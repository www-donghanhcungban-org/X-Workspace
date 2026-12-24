import { createServer, type Server } from "node:http";
import { connect, createServer as createTcp, type AddressInfo } from "node:net";
import type { Server as TcpServer, Socket } from "node:net";
import { execFileSync, spawnSync } from "node:child_process";
import { createSecureServer } from "node:http2";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { ConfigError, loadEnv, redactEnv } from "@/src/config/env";
import { createSocialApiProvider } from "@/src/providers/socialapi";
import { createSocialEgress } from "@/src/security/social-fetch";
import { createTelegramTransport } from "@/src/tasks/telegram";

// F-011: mọi yêu cầu tới mạng xã hội đi qua proxy; thiếu/hỏng proxy là dừng, không bao giờ nối thẳng. Test dùng máy chủ thật
// trên loopback để thấy đúng đường đi của gói tin.
const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
});
const listen = async (s: Server | TcpServer) => {
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  return (s.address() as AddressInfo).port;
};
function track(s: TcpServer) {
  const open = new Set<Socket>();
  s.on("connection", (c) => {
    open.add(c);
    c.on("error", () => undefined).on("close", () => open.delete(c));
  });
  cleanups.push(async () => {
    open.forEach((c) => c.destroy());
    await new Promise((r) => s.close(r));
  });
}

/** Chứng chỉ tự ký, chỉ tồn tại trong lần chạy test này. */
function selfSigned() {
  const dir = mkdtempSync(join(tmpdir(), "xw-tls-"));
  const [key, cert] = [join(dir, "k"), join(dir, "c")];
  try {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "ec",
        "-pkeyopt",
        "ec_paramgen_curve:P-256",
        "-nodes",
        "-days",
        "1",
        "-subj",
        "/CN=localhost",
        "-keyout",
        key,
        "-out",
        cert,
      ],
      { stdio: "ignore" },
    );
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Máy chủ đích, ghi lại số yêu cầu nhận được. */
async function target() {
  const hits: string[] = [];
  const s = createServer((req, res) => {
    hits.push(`${req.method} ${req.url}`);
    req.resume();
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ success: true, message_ids: ["m1"] }));
  });
  track(s);
  return { port: await listen(s), hits };
}

/** HTTP proxy: nhận CONNECT rồi nối tới đích. Tên miền lạ được dẫn về đích giả, nên chỉ proxy biết đường. */
async function httpProxy(to: number, status = 200) {
  const seen: { host: string; auth?: string }[] = [];
  const s = createServer((_, res) => res.writeHead(400).end());
  s.on("connect", (req, socket: Socket) => {
    seen.push({
      host: req.url!,
      auth: req.headers["proxy-authorization"],
    });
    if (status !== 200)
      return void socket.end(`HTTP/1.1 ${status} Khong\r\n\r\n`);
    const up = connect(to, "127.0.0.1", () => {
      socket.write("HTTP/1.1 200 OK\r\n\r\n");
      up.pipe(socket).pipe(up);
    });
    up.on("error", () => socket.destroy());
    socket.on("error", () => up.destroy());
  });
  track(s);
  return { port: await listen(s), seen };
}

/** SOCKS5 không mật khẩu, ghi tên miền được yêu cầu (chứng tỏ DNS do proxy phân giải). */
async function socksProxy(to: number) {
  const seen: string[] = [];
  const s = createTcp((c) => {
    c.once("data", () => {
      c.write(Buffer.from([5, 0]));
      c.once("data", (d: Buffer) => {
        // [5, 1, 0, 3, độ dài, tên miền…, cổng(2)]
        seen.push(
          d[3] === 3 ? d.subarray(5, 5 + d[4]!).toString() : `loại ${d[3]}`,
        );
        const up = connect(to, "127.0.0.1", () => {
          c.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0]));
          up.pipe(c).pipe(up);
        });
        up.on("error", () => c.destroy());
      });
    });
  });
  track(s);
  return { port: await listen(s), seen };
}

const egress = (
  url?: string,
  enabled: "true" | "false" = "true",
  tunnelTimeoutMs?: number,
) => {
  const e = createSocialEgress(
    { SOCIAL_PROXY_ENABLED: enabled, SOCIAL_PROXY_URL: url },
    tunnelTimeoutMs,
  );
  cleanups.push(() => e.close().catch(() => undefined));
  return e;
};
/** Tên không tồn tại: máy này không tự nối tới được. */
const HOST = "mang-xa-hoi.invalid";

describe("F-011/AC-01: mặc định bật, thiếu proxy thì chặn", () => {
  it("không gọi mạng khi chưa cấu hình proxy", async () => {
    const t = await target();
    const direct = vi.spyOn(globalThis, "fetch");
    const e = egress(undefined);
    expect(e.mode).toBe("blocked");
    await expect(e.fetch(`http://127.0.0.1:${t.port}/`)).rejects.toMatchObject({
      code: "proxy_required",
    });
    expect(t.hits).toEqual([]);
    expect(direct).not.toHaveBeenCalled();
    direct.mockRestore();
  });

  it("biến môi trường: bật khi bỏ trống; nhận http/https/socks5; từ chối địa chỉ sai; mật khẩu proxy bị che", () => {
    const base = {
      DATABASE_URL: "postgres://u:p@localhost:5432/db",
      BETTER_AUTH_SECRET: "x".repeat(40),
      BETTER_AUTH_URL: "http://localhost:3000",
      APP_SECRET_KEY: Buffer.alloc(32, 1).toString("base64"),
    };
    expect(loadEnv({ ...base, SOCIAL_PROXY_ENABLED: " " })).toMatchObject({
      SOCIAL_PROXY_ENABLED: "true",
    });
    for (const url of [
      "http://vpn:8888",
      "https://proxy.example.com:443",
      "socks5://u:mat-khau@10.0.0.1:1080",
    ]) {
      const env = loadEnv({ ...base, SOCIAL_PROXY_URL: url });
      expect(env.SOCIAL_PROXY_URL).toBe(url);
      expect(JSON.stringify(redactEnv(env))).not.toContain("mat-khau");
    }
    for (const url of [
      "vpn:8888",
      "ftp://vpn:21",
      "http://169.254.169.254",
      "http://vpn:8888/duong-dan",
      "http://vpn:8888?x=1",
      "http://u:100%@vpn:8888",
    ])
      expect(() => loadEnv({ ...base, SOCIAL_PROXY_URL: url }), url).toThrow(
        ConfigError,
      );
    expect(() => loadEnv({ ...base, SOCIAL_PROXY_ENABLED: "no" })).toThrow(
      ConfigError,
    );
  });
});

describe("F-011/AC-02: mọi yêu cầu đi qua proxy", () => {
  it("HTTP proxy có tài khoản: đích chỉ tới được qua proxy, tên miền do proxy phân giải", async () => {
    const t = await target();
    const p = await httpProxy(t.port);
    const e = egress(`http://u:p%40ss@127.0.0.1:${p.port}`);
    expect(e.mode).toBe("proxy");
    const res = await e.fetch(`http://${HOST}/v1/posts`, {
      signal: AbortSignal.timeout(5_000),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true });
    expect(p.seen).toEqual([
      {
        host: `${HOST}:80`,
        auth: `Basic ${Buffer.from("u:p@ss").toString("base64")}`,
      },
    ]);
    expect(t.hits).toEqual(["GET /v1/posts"]);
  });

  it("SOCKS5: gửi tên miền cho proxy, không tự tra DNS", async () => {
    const t = await target();
    const p = await socksProxy(t.port);
    const res = await egress(`socks5://127.0.0.1:${p.port}`).fetch(
      `http://${HOST}/x`,
    );
    expect(res.status).toBe(200);
    expect(p.seen).toEqual([HOST]);
  });

  it("proxy https:// chào cả HTTP/2: vẫn đi qua được", async () => {
    const t = await target();
    const seen: string[] = [];
    const s = createSecureServer({ ...selfSigned(), allowHTTP1: true });
    s.on(
      "connect",
      (req: { url?: string; httpVersion: string }, socket: Socket) => {
        seen.push(req.httpVersion);
        const up = connect(t.port, "127.0.0.1", () => {
          socket.write("HTTP/1.1 200 OK\r\n\r\n");
          up.pipe(socket).pipe(up);
        });
      },
    );
    track(s);
    const port = await listen(s);
    vi.stubEnv("NODE_TLS_REJECT_UNAUTHORIZED", "0");
    try {
      const res = await egress(`https://localhost:${port}`).fetch(
        `http://${HOST}/`,
      );
      expect(res.status).toBe(200);
    } finally {
      vi.unstubAllEnvs();
    }
    expect(seen).toEqual(["1.1"]);
  });

  it("nạp lớp đường ra không đổi proxy của fetch toàn cục (NODE_USE_ENV_PROXY)", () => {
    const script = `
      const before = globalThis[Symbol.for("undici.globalDispatcher.1")];
      await import("./src/security/social-fetch.ts");
      const after = globalThis[Symbol.for("undici.globalDispatcher.1")];
      console.log(before !== undefined && before === after);`;
    const r = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", script],
      {
        env: {
          PATH: process.env.PATH,
          NODE_ENV: "test",
          NODE_USE_ENV_PROXY: "1",
          HTTP_PROXY: "http://127.0.0.1:9",
        },
        encoding: "utf-8",
      },
    );
    expect(r.stdout.trim()).toBe("true");
  });

  it("nơi nối các phần dùng đường ra chung cho mọi kênh mạng xã hội", () => {
    const src = readFileSync("src/server/container.ts", "utf-8");
    for (const call of [
      "createSocialApiProvider({",
      "createTelegramTransport({",
    ]) {
      const at = src.indexOf(call);
      expect(at, call).toBeGreaterThan(-1);
      expect(src.slice(at, src.indexOf("})", at)), call).toContain(
        "fetch: egress.fetch",
      );
    }
  });
});

describe("F-011/AC-03 (ca lỗi): proxy hỏng thì dừng, không nối thẳng", () => {
  it("proxy tắt hoặc từ chối: báo chắc chắn chưa gửi, đích không nhận gì", async () => {
    const t = await target();
    const url = `http://127.0.0.1:${t.port}/`;
    const refused = await httpProxy(t.port, 403);
    const closed = createTcp();
    const deadPort = await listen(closed);
    await new Promise((r) => closed.close(r));
    for (const proxy of [
      `http://127.0.0.1:${refused.port}`,
      `http://127.0.0.1:${deadPort}`,
      `socks5://127.0.0.1:${deadPort}`,
      "http://khong-co.invalid:8888",
    ])
      await expect(egress(proxy).fetch(url), proxy).rejects.toMatchObject({
        code: "proxy_unavailable",
      });
    expect(t.hits).toEqual([]);
  });

  it("proxy đóng kết nối, hoặc không phải proxy: cũng là chưa gửi", async () => {
    const slam = createServer();
    slam.on("connect", (_, socket: Socket) => socket.destroy());
    const garbage = createTcp((c) => c.once("data", () => c.end("xin chào\n")));
    for (const s of [slam, garbage]) {
      track(s);
      const url = `http://127.0.0.1:${await listen(s)}`;
      for (const to of [`http://${HOST}/`, `https://${HOST}/`])
        await expect(egress(url).fetch(to), to).rejects.toMatchObject({
          code: "proxy_unavailable",
        });
    }
  });

  it("proxy treo một lần: báo chưa gửi sớm, yêu cầu kế tiếp đi được ngay", async () => {
    const t = await target();
    let calls = 0;
    const s = createServer();
    s.on("connect", (_, socket: Socket) => {
      if (++calls === 1) return;
      const up = connect(t.port, "127.0.0.1", () => {
        socket.write("HTTP/1.1 200 OK\r\n\r\n");
        up.pipe(socket).pipe(up);
      });
    });
    track(s);
    const e = egress(`http://127.0.0.1:${await listen(s)}`, "true", 500);
    const send = () =>
      e.fetch(`http://${HOST}/`, { signal: AbortSignal.timeout(8_000) });
    await expect(send()).rejects.toMatchObject({ code: "proxy_unavailable" });
    expect((await send()).status).toBe(200);
    expect(t.hits).toHaveLength(1);
  });

  it("đứt sau khi đường đã mở: không kết luận là chưa gửi", async () => {
    const cut = createServer((req) => req.socket.destroy());
    track(cut);
    const p = await httpProxy(await listen(cut));
    const err = await egress(`http://127.0.0.1:${p.port}`)
      .fetch(`http://${HOST}/`, { method: "POST", body: "{}" })
      .then(
        () => null,
        (e: unknown) => e,
      );
    expect(err).toBeInstanceOf(Error);
    expect((err as { code?: string }).code).not.toBe("proxy_unavailable");
  });

  it("gửi tin khi proxy chưa có hoặc hỏng là TỪ CHỐI (chưa gửi), không phải chưa rõ", async () => {
    const send = (url?: string) =>
      createSocialApiProvider({
        apiKey: "k",
        baseUrl: "https://api.social-api.invalid/v1",
        fetch: egress(url).fetch,
      }).sendMessage!({
        platform: "facebook",
        accountId: "a",
        conversationId: "c",
        text: "Dạ",
      });
    await expect(send()).rejects.toMatchObject({
      name: "SendRejectedError",
      code: "client.proxy_required",
      reason: "rejected",
    });
    await expect(send("http://khong-co.invalid:1")).rejects.toMatchObject({
      name: "SendRejectedError",
      code: "client.proxy_unavailable",
    });
  });
});

describe("F-011/AC-02: không còn đường ra nào khác", () => {
  it("chỉ các lớp nhận fetch từ ngoài mới biết địa chỉ mạng xã hội; script vận hành cũng qua đường ra chung", () => {
    const files = ["src", "app", "scripts"].flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: "utf-8" })
        .filter((f) => /\.(ts|tsx|mjs)$/.test(f))
        .map((f) => `${dir}/${f.replaceAll("\\", "/")}`),
    );
    const knows = files.filter((f) =>
      /api\.telegram\.org|api\.social-api\.ai/.test(readFileSync(f, "utf-8")),
    );
    expect(knows.sort()).toEqual([
      "scripts/telegram-webhook.mjs",
      "src/config/env.ts",
      "src/providers/socialapi/client.ts",
      "src/providers/socialapi/matrix.ts",
      "src/tasks/telegram.ts",
    ]);
    expect(readFileSync("scripts/telegram-webhook.mjs", "utf-8")).toContain(
      "fetchImpl: egress.fetch",
    );
  });

  it("script webhook Telegram dừng khi chưa có proxy", () => {
    const r = spawnSync(process.execPath, ["scripts/telegram-webhook.mjs"], {
      env: { PATH: process.env.PATH, NODE_ENV: "test" },
      encoding: "utf-8",
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Chưa có SOCIAL_PROXY_URL");
  });

  it("Telegram: proxy thiếu hoặc hỏng là chưa gửi, nêu đúng lý do", async () => {
    const send = (url?: string) =>
      createTelegramTransport({
        token: "123:" + "a".repeat(32),
        fetch: egress(url).fetch,
      }).send({ chatId: "1", text: "Dạ" });
    await expect(send()).rejects.toMatchObject({
      code: "telegram.proxy_required",
      outcome: "rejected",
    });
    await expect(send("http://khong-co.invalid:1")).rejects.toMatchObject({
      code: "telegram.proxy_unavailable",
      outcome: "rejected",
    });
  });
});

describe("F-011/AC-04: tắt được", () => {
  it("SOCIAL_PROXY_ENABLED=false thì nối thẳng, kể cả khi còn địa chỉ proxy", async () => {
    const t = await target();
    const e = egress("http://khong-co.invalid:1", "false");
    expect(e.mode).toBe("direct");
    expect((await e.fetch(`http://127.0.0.1:${t.port}/ok`)).status).toBe(200);
    expect(t.hits).toEqual(["GET /ok"]);
  });
});
