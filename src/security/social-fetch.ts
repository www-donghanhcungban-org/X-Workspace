// Thứ tự quan trọng: phải đứng trước `undici`. Đuôi `.ts` để script chạy bằng Node trực tiếp cũng nạp được.
import { restoreGlobalDispatcher } from "./global-dispatcher.ts";
import {
  Pool,
  ProxyAgent,
  Socks5ProxyAgent,
  fetch as undiciFetch,
} from "undici";

import type { Env } from "../config/env";

restoreGlobalDispatcher();

/**
 * Đường ra mạng xã hội (F-011). Mặc định mọi yêu cầu tới mạng xã hội phải đi qua proxy/VPN do người vận hành chỉ định; thiếu
 * proxy hoặc proxy hỏng thì yêu cầu bị chặn, KHÔNG BAO GIỜ tự chuyển sang nối thẳng. Tắt bằng `SOCIAL_PROXY_ENABLED=false`.
 */
export type SocialEgressMode =
  /** Đi qua proxy. */
  | "proxy"
  /** Bắt buộc proxy nhưng chưa cấu hình: chặn hết. */
  | "blocked"
  /** Người vận hành đã tắt: nối thẳng. */
  | "direct";

/** Yêu cầu CHƯA rời khỏi máy chủ hoặc proxy: chắc chắn nhà cung cấp chưa nhận gì. Không mang địa chỉ proxy (có thể có mật khẩu). */
export class SocialProxyError extends Error {
  readonly code: "proxy_required" | "proxy_unavailable";

  constructor(code: "proxy_required" | "proxy_unavailable") {
    super(
      code === "proxy_required"
        ? "Chưa cấu hình proxy cho mạng xã hội."
        : "Không đi qua được proxy của mạng xã hội.",
    );
    this.name = "SocialProxyError";
    this.code = code;
  }
}

export interface SocialEgress {
  readonly mode: SocialEgressMode;
  readonly fetch: typeof fetch;
  close(): Promise<void>;
}

/** Nơi gọi tự đặt hạn chờ; đây là chốt cuối để proxy treo không giữ yêu cầu mãi. */
const FALLBACK_TIMEOUT_MS = 60_000;
const bounded = <T extends { signal?: unknown }>(init?: T) => ({
  ...init,
  signal: (init?.signal ??
    AbortSignal.timeout(FALLBACK_TIMEOUT_MS)) as AbortSignal,
});

/**
 * Hạn chờ proxy mở đường tới đích, ngắn hơn hạn chờ của nơi gọi. Undici mặc định chờ 300 giây và giữ mọi yêu cầu sau xếp hàng
 * theo, nên một lần proxy treo sẽ làm tắc tất cả dù proxy đã khoẻ lại.
 */
const TUNNEL_TIMEOUT_MS = 10_000;

/** Lỗi ở bước mở đường được gắn nhãn ngay tại đây: khi đó yêu cầu thật chắc chắn chưa đi. */
function tunnelPool(origin: URL, opts: object, timeoutMs: number): Pool {
  const pool = new Pool(origin, {
    ...opts,
    allowH2: false,
    headersTimeout: timeoutMs,
  });
  const connect = pool.connect.bind(pool) as (o: never) => Promise<never>;
  pool.connect = ((o: never) =>
    connect(o).catch(() => {
      throw new SocialProxyError("proxy_unavailable");
    })) as typeof pool.connect;
  return pool;
}

export function socialEgressMode(
  env: Pick<Env, "SOCIAL_PROXY_ENABLED" | "SOCIAL_PROXY_URL">,
): SocialEgressMode {
  if (env.SOCIAL_PROXY_ENABLED === "false") return "direct";
  return env.SOCIAL_PROXY_URL === undefined ? "blocked" : "proxy";
}

export function createSocialEgress(
  env: Pick<Env, "SOCIAL_PROXY_ENABLED" | "SOCIAL_PROXY_URL">,
  tunnelTimeoutMs = TUNNEL_TIMEOUT_MS,
): SocialEgress {
  const mode = socialEgressMode(env);
  if (mode === "direct")
    return {
      mode,
      fetch: (input, init) => fetch(input, bounded(init)),
      close: async () => {},
    };
  if (mode === "blocked")
    return {
      mode,
      fetch: () => Promise.reject(new SocialProxyError("proxy_required")),
      close: async () => {},
    };
  const url = env.SOCIAL_PROXY_URL!;
  const dispatcher = /^socks5:/i.test(url)
    ? // Proxy phân giải tên miền, nên cả truy vấn DNS cũng không đi thẳng.
      new Socks5ProxyAgent(url)
    : new ProxyAgent({
        uri: url,
        proxyTunnel: true,
        // Đường hầm chết im lặng thì HTTP/2 vẫn dùng lại phiên cũ tới hai phút; HTTP/1.1 đóng và mở đường mới ngay.
        allowH2: false,
        // Chặng tới chính proxy `https://` có tuỳ chọn riêng; để h2 thì lệnh CONNECT của undici hỏng ngay.
        proxyTls: { allowH2: false },
        connectTimeout: tunnelTimeoutMs,
        clientFactory: (origin, opts) =>
          tunnelPool(origin, opts, tunnelTimeoutMs),
      });
  const viaProxy = async (input: unknown, init?: object) => {
    try {
      return await undiciFetch(input as string, {
        ...bounded(init),
        dispatcher,
      });
    } catch (e) {
      if (neverSent(e)) throw new SocialProxyError("proxy_unavailable");
      throw e;
    }
  };
  return {
    mode,
    // Cùng chuẩn fetch với bản có sẵn của Node; chỉ khác kiểu khai báo.
    fetch: viaProxy as unknown as typeof fetch,
    close: () => dispatcher.close(),
  };
}

/**
 * Lỗi chắc chắn xảy ra trước khi yêu cầu được gửi: không nối được tới proxy, hoặc proxy từ chối mở đường tới đích. Lỗi đứt giữa
 * chừng (ECONNRESET…) KHÔNG nằm ở đây vì yêu cầu có thể đã tới nơi.
 */
function neverSent(e: unknown): boolean {
  // `fetch` bọc nguyên nhân thật qua một tới hai lớp `cause`.
  for (let depth = 0; e instanceof Error && depth < 5; depth++, e = e.cause) {
    if (isConnectFailure(e)) return true;
    if (e instanceof AggregateError)
      return e.errors.length > 0 && e.errors.every(isConnectFailure);
  }
  return false;
}

function isConnectFailure(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const { code: raw, syscall } = e as { code?: unknown; syscall?: unknown };
  const code = typeof raw === "string" ? raw : "";
  return (
    e instanceof SocialProxyError ||
    syscall === "connect" ||
    syscall === "getaddrinfo" ||
    code === "UND_ERR_CONNECT_TIMEOUT" ||
    code.startsWith("UND_ERR_SOCKS5") ||
    /when HTTP Tunneling/.test(e.message)
  );
}
