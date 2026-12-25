import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { LOCAL_HOSTS } from "./config.ts";

/**
 * Tuỳ chọn được nhớ cho lần chạy sau, để chỉ cần gõ `npm run companion`. Không nhớ `--no-proxy`: nối thẳng phải là lựa chọn
 * nói ra mỗi lần. Không nhớ mật khẩu proxy.
 */
const REMEMBERED = [
  "url",
  "windows",
  "zoom",
  "rest",
  "hours",
  "roles",
  "proxy",
] as const;
export type Settings = Partial<Record<(typeof REMEMBERED)[number], string>>;

/** Giá trị người dùng nêu trên dòng lệnh. Tham số sai để `parseConfig` báo lỗi. */
function typed(args: string[]): Record<string, unknown> {
  return parseArgs({
    args,
    strict: false,
    options: {
      ...Object.fromEntries(
        REMEMBERED.map((key) => [key, { type: "string" as const }]),
      ),
      "no-proxy": { type: "boolean" },
    },
  }).values;
}

function isLocal(address: unknown): boolean {
  if (typeof address !== "string") return false;
  try {
    return LOCAL_HOSTS.includes(new URL(address).hostname);
  } catch {
    return false;
  }
}

/** Ghép tuỳ chọn đã nhớ vào trước dòng lệnh: điều người dùng gõ lần này luôn thắng. */
export function withSaved(
  saved: Settings,
  args: string[],
  env: Record<string, string | undefined> = {},
): string[] {
  const now = typed(args);
  const skip = new Set<string>(Object.keys(now));
  // X-Workspace chạy ngay trên máy này thì không đi qua proxy đã nhớ của máy khác.
  if (
    now["no-proxy"] ||
    env.XW_COMPANION_PROXY?.trim() ||
    (isLocal(now.url ?? saved.url) && !isLocal(saved.proxy))
  )
    skip.add("proxy");
  // Vai chia theo từng cửa sổ: đổi số cửa sổ thì vai cũ không còn khớp.
  if (now.windows !== undefined && now.windows !== (saved.windows ?? "4"))
    skip.add("roles");
  const before = REMEMBERED.flatMap((key) =>
    saved[key] === undefined || skip.has(key) ? [] : [`--${key}=${saved[key]}`],
  );
  return [...before, ...args];
}

/**
 * Phần của dòng lệnh đã ghép nên nhớ. Chỉ gọi sau khi `parseConfig` đã nhận. `saved` là điều đã nhớ: proxy bị gác lại cho
 * lần chạy này (nối thẳng, máy cục bộ, biến môi trường) thì vẫn còn cho lần sau.
 */
export function toRemember(args: string[], saved: Settings = {}): Settings {
  const now = typed(args);
  const out: Settings = {};
  for (const key of REMEMBERED) {
    const value = now[key];
    if (typeof value !== "string") continue;
    if (key === "proxy" && (!value || now["no-proxy"] || hasSecret(value)))
      continue;
    out[key] = key === "url" ? withoutSecrets(value) : value;
  }
  if (now.proxy === undefined && saved.proxy) out.proxy = saved.proxy;
  return out;
}

/** Địa chỉ chép từ trình duyệt có thể kèm tài khoản hay mã trong tham số. */
function withoutSecrets(address: string): string {
  const url = new URL(address);
  url.username = url.password = url.search = url.hash = "";
  return url.href;
}

function hasSecret(proxy: string): boolean {
  const url = new URL(proxy);
  return url.username !== "" || url.password !== "";
}

/** Tệp thiếu hoặc hỏng thì coi như chưa nhớ gì. */
export function readSettings(file: string): Settings {
  if (!existsSync(file)) return {};
  try {
    const value: unknown = JSON.parse(readFileSync(file, "utf-8"));
    if (typeof value !== "object" || value === null) return {};
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      REMEMBERED.flatMap((key) =>
        typeof record[key] === "string" ? [[key, record[key]]] : [],
      ),
    );
  } catch {
    return {};
  }
}

export function writeSettings(file: string, settings: Settings): void {
  writeFileSync(`${file}.tmp`, JSON.stringify(settings, null, 2), {
    mode: 0o600,
  });
  renameSync(`${file}.tmp`, file);
}
