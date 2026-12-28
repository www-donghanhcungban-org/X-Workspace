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
/** `proxyFor`: proxy đã nhớ được dùng với X-Workspace ở máy này (`local`) hay ở máy chủ (`remote`). */
export type Settings = Partial<
  Record<(typeof REMEMBERED)[number] | "proxyFor" | "localProxy", string>
>;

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

function localProxy(saved: Settings): string | undefined {
  const value =
    saved.localProxy ?? (saved.proxyFor === "local" ? saved.proxy : undefined);
  return isLocal(value) ? value : undefined;
}

function remoteProxy(saved: Settings): string | undefined {
  return saved.proxyFor === "local" && isLocal(saved.proxy)
    ? undefined
    : saved.proxy;
}

/** Ghép tuỳ chọn đã nhớ vào trước dòng lệnh: điều người dùng gõ lần này luôn thắng. */
export function withSaved(
  saved: Settings,
  args: string[],
  env: Record<string, string | undefined> = {},
): string[] {
  const now = typed(args);
  const skip = new Set<string>(Object.keys(now));
  // Không tự dùng đường hầm của máy chủ cho cookie cục bộ, kể cả cổng loopback.
  const local = isLocal(now.url ?? saved.url);
  const proxy = local ? localProxy(saved) : remoteProxy(saved);
  if (now["no-proxy"] || env.XW_COMPANION_PROXY?.trim()) skip.add("proxy");
  const defaults = { ...saved, proxy };
  // Vai chia theo từng cửa sổ: đổi số cửa sổ thì vai cũ không còn khớp.
  if (now.windows !== undefined && now.windows !== (saved.windows ?? "4"))
    skip.add("roles");
  const before = REMEMBERED.flatMap((key) =>
    defaults[key] === undefined || skip.has(key)
      ? []
      : [`--${key}=${defaults[key]}`],
  );
  return [...before, ...args];
}

/**
 * Phần của dòng lệnh đã ghép nên nhớ. Chỉ gọi sau khi `parseConfig` đã nhận. `saved` là điều đã nhớ: proxy bị gác lại cho
 * lần chạy này bằng --no-proxy thì vẫn còn cho lần sau.
 */
export function toRemember(
  args: string[],
  saved: Settings = {},
  env: Record<string, string | undefined> = {},
): Settings {
  const now = typed(args);
  const out: Settings = {};
  for (const key of REMEMBERED) {
    const value = now[key];
    if (typeof value !== "string") continue;
    if (key === "proxy" && (!value || now["no-proxy"] || hasSecret(value)))
      continue;
    out[key] = key === "url" ? withoutSecrets(value) : value;
  }
  // Chỉ thay proxy của đích hiện tại. Biến môi trường không ghi ra đĩa.
  const replace =
    !now["no-proxy"] &&
    (now.proxy !== undefined || !!env.XW_COMPANION_PROXY?.trim());
  const local = isLocal(out.url);
  const here = local && replace ? out.proxy : localProxy(saved);
  const remote = !local && replace ? out.proxy : remoteProxy(saved);
  delete out.proxy;
  if (here && !hasSecret(here)) out.localProxy = here;
  if (remote && URL.canParse(remote) && !hasSecret(remote)) {
    out.proxy = remote;
    out.proxyFor = "remote";
  }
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
      [...REMEMBERED, "proxyFor", "localProxy"].flatMap((key) =>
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
