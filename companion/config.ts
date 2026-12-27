import { parseArgs } from "node:util";

import type { Range, WorkingHours } from "./pacing.ts";

export const ROLES = ["replies", "inbox", "posts"] as const;
export type Role = (typeof ROLES)[number];

/** Phân vai mặc định, lấy từ đầu theo số cửa sổ: soạn nháp là việc chính. */
const DEFAULT_ROLES: readonly Role[] = [
  "replies",
  "inbox",
  "replies",
  "posts",
  "replies",
  "replies",
  "inbox",
  "replies",
];

/** `server` không kèm tài khoản, đúng dạng Playwright nhận. */
export interface ProxyConfig {
  server: string;
  username?: string;
  password?: string;
}

export interface CompanionConfig {
  /** `https://may-chu/app/<workspaceId>`, không có dấu / cuối. */
  workspaceUrl: string;
  roles: Role[];
  zoomPercent: number;
  restMs: Range;
  hours: WorkingHours | null;
  /** Proxy cho mọi gói tin của Companion; null là nối thẳng. */
  proxy: ProxyConfig | null;
  /** Dừng sau chừng này lượt mỗi cửa sổ; null là chạy tới khi được dừng. */
  maxCycles: number | null;
}

/** Lỗi do tham số người dùng nhập: chỉ in thông điệp, không in stack. */
export class ConfigError extends Error {}

export const USAGE = `Cách dùng: npm run companion -- --url <địa chỉ workspace> [tuỳ chọn]
Tuỳ chọn được nhớ cho lần sau, nên các lần sau chỉ cần: npm run companion

  --url <url>         Địa chỉ trang Tổng quan của workspace, vd https://may-chu/app/<mã workspace> (bắt buộc)
  --windows <4-8>     Số cửa sổ Chrome (mặc định 4)
  --zoom <25-200>     Mức zoom trang, phần trăm (mặc định 50)
  --rest <a-b>        Khoảng nghỉ ngẫu nhiên giữa hai lượt, vd 45s-8m (mặc định 45s-8m)
  --hours <a-b>       Chỉ làm trong giờ này theo giờ máy, vd 08:00-18:00 (mặc định: mọi lúc)
  --roles <danh sách> Vai từng cửa sổ, cách nhau dấu phẩy: replies, inbox, posts
  --max-cycles <n>    Mỗi cửa sổ làm n lượt rồi dừng
  --proxy <url>       Proxy hoặc cổng proxy của VPN: http://, https:// hoặc socks5://máy:cổng. Proxy có mật khẩu thì đặt ở biến
                      môi trường XW_COMPANION_PROXY để không lộ trong danh sách tiến trình
  --no-proxy          Tắt proxy, nối thẳng. Mặc định bắt buộc có proxy, trừ khi X-Workspace chạy ngay trên máy này.
                      Không được nhớ: phải gõ mỗi lần
  --dock              Bật thanh nổi trên Windows cho lần chạy này
  --reset             Quên tuỳ chọn đã nhớ`;

export const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
const WORKSPACE_PATH =
  /^\/app\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/i;

function parseUrl(raw: string | undefined): string {
  if (!raw) throw new ConfigError(`Thiếu --url.\n\n${USAGE}`);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ConfigError("--url không phải địa chỉ hợp lệ.");
  }
  const local = LOCAL_HOSTS.includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local))
    throw new ConfigError("--url phải là https (http chỉ cho máy cục bộ).");
  const path = WORKSPACE_PATH.exec(url.pathname)?.[0];
  if (!path)
    throw new ConfigError(
      "--url phải trỏ tới một workspace: mở trang Tổng quan rồi chép địa chỉ dạng …/app/<mã workspace>.",
    );
  return url.origin + path;
}

function parseProxy(raw: string): ProxyConfig {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    // Không in lại giá trị: có thể chứa mật khẩu.
    throw new ConfigError("Địa chỉ proxy không hợp lệ.");
  }
  if (
    !["http:", "https:", "socks5:"].includes(u.protocol) ||
    !u.hostname ||
    !["", "/"].includes(u.pathname) ||
    u.search ||
    u.hash
  )
    throw new ConfigError(
      "Proxy phải có dạng http://máy:cổng, https://máy:cổng hoặc socks5://máy:cổng.",
    );
  if (u.protocol === "socks5:" && u.username)
    throw new ConfigError(
      "Chrome không hỗ trợ SOCKS5 có mật khẩu; hãy dùng cổng HTTP của proxy.",
    );
  try {
    return {
      server: `${u.protocol}//${u.host}`,
      ...(u.username && {
        username: decodeURIComponent(u.username),
        password: decodeURIComponent(u.password),
      }),
    };
  } catch {
    throw new ConfigError(
      "Ký tự đặc biệt trong mật khẩu proxy phải được mã hoá phần trăm, vd % thành %25.",
    );
  }
}

/** Mặc định bắt buộc proxy: thiếu thì từ chối chạy, không lặng lẽ nối thẳng. */
function resolveProxy(
  workspaceUrl: string,
  raw: string | undefined,
  off: boolean,
): ProxyConfig | null {
  if (off) return null;
  const local = LOCAL_HOSTS.includes(new URL(workspaceUrl).hostname);
  if (raw) {
    const proxy = parseProxy(raw);
    // Với proxy ở máy khác thì `localhost` là chính máy đó: không mở được trang, mà cookie đăng nhập lại đi ra ngoài.
    if (local && !LOCAL_HOSTS.includes(new URL(proxy.server).hostname))
      throw new ConfigError(
        "X-Workspace đang chạy ngay trên máy này nên không đi qua proxy ở máy khác được; hãy thêm --no-proxy.",
      );
    return proxy;
  }
  if (local) return null;
  throw new ConfigError(
    "Chưa có proxy. Đặt --proxy <địa chỉ> hoặc biến XW_COMPANION_PROXY; muốn nối thẳng thì thêm --no-proxy.",
  );
}

function parseIntIn(name: string, raw: string, min: number, max: number) {
  const n = /^\d{1,9}$/.test(raw) ? Number(raw) : NaN;
  if (!(n >= min && n <= max))
    throw new ConfigError(`--${name} phải là số nguyên từ ${min} đến ${max}.`);
  return n;
}

const UNIT_MS = { s: 1_000, m: 60_000, h: 3_600_000 } as const;
/** Dưới mức này nhịp không còn giống người và dồn tải lên máy chủ. */
const MIN_REST_MS = 10_000;
const MAX_REST_MS = 6 * UNIT_MS.h;

function parseRest(raw: string): Range {
  const m = /^(\d{1,5})([smh])-(\d{1,5})([smh])$/.exec(raw);
  if (!m) throw new ConfigError("--rest phải có dạng 45s-8m.");
  const min = Number(m[1]) * UNIT_MS[m[2] as keyof typeof UNIT_MS];
  const max = Number(m[3]) * UNIT_MS[m[4] as keyof typeof UNIT_MS];
  if (min < MIN_REST_MS || max > MAX_REST_MS || min >= max)
    throw new ConfigError(
      "--rest phải tăng dần, ngắn nhất 10s và dài nhất 6h.",
    );
  return { min, max };
}

function parseHours(raw: string): WorkingHours {
  const m = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/.exec(raw);
  const [h1, m1, h2, m2] = (m ?? []).slice(1).map(Number);
  const minutes = (h: number | undefined, min: number | undefined) =>
    h !== undefined && min !== undefined && h < 24 && min < 60
      ? h * 60 + min
      : NaN;
  const start = minutes(h1, m1);
  const end = minutes(h2, m2);
  if (Number.isNaN(start) || Number.isNaN(end) || start === end)
    throw new ConfigError("--hours phải có dạng 08:00-18:00.");
  return { start, end };
}

function parseRoles(raw: string | undefined, windows: number): Role[] {
  if (raw === undefined) return DEFAULT_ROLES.slice(0, windows);
  const names = raw.split(",").map((s) => s.trim());
  const roles = names.filter((n): n is Role =>
    (ROLES as readonly string[]).includes(n),
  );
  if (roles.length !== names.length)
    throw new ConfigError(`--roles chỉ nhận: ${ROLES.join(", ")}.`);
  if (roles.length !== windows)
    throw new ConfigError(
      `--roles có ${roles.length} vai nhưng có ${windows} cửa sổ.`,
    );
  return roles;
}

export function parseConfig(
  args: string[],
  env: Record<string, string | undefined> = {},
): CompanionConfig {
  let v;
  try {
    v = parseArgs({
      args,
      options: {
        url: { type: "string" },
        windows: { type: "string", default: "4" },
        zoom: { type: "string", default: "50" },
        rest: { type: "string", default: "45s-8m" },
        hours: { type: "string" },
        roles: { type: "string" },
        "max-cycles": { type: "string" },
        proxy: { type: "string" },
        "no-proxy": { type: "boolean", default: false },
      },
    }).values;
  } catch (e) {
    throw new ConfigError(`${(e as Error).message}\n\n${USAGE}`);
  }
  if (v.proxy !== undefined && v["no-proxy"])
    throw new ConfigError("Chỉ dùng một trong hai: --proxy hoặc --no-proxy.");
  const windows = parseIntIn("windows", v.windows, 4, 8);
  const workspaceUrl = parseUrl(v.url);
  return {
    workspaceUrl,
    proxy: resolveProxy(
      workspaceUrl,
      v.proxy ?? env.XW_COMPANION_PROXY?.trim(),
      v["no-proxy"],
    ),
    roles: parseRoles(v.roles, windows),
    zoomPercent: parseIntIn("zoom", v.zoom, 25, 200),
    restMs: parseRest(v.rest),
    hours: v.hours === undefined ? null : parseHours(v.hours),
    maxCycles:
      v["max-cycles"] === undefined
        ? null
        : parseIntIn("max-cycles", v["max-cycles"], 1, 1_000_000),
  };
}
