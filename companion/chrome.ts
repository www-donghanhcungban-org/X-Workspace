import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

import {
  Browser,
  detectBrowserPlatform,
  getInstalledBrowsers,
  getVersionComparator,
  install,
  resolveBuildId,
  uninstall,
} from "@puppeteer/browsers";

/**
 * Luôn dùng nhân Chrome ổn định mới nhất: mỗi lần khởi động hỏi Google bản Stable hiện hành (Chrome for Testing) và tải về
 * nếu máy chưa có. Bản này nằm riêng trong thư mục của Companion, không đụng Chrome đang dùng hằng ngày.
 */
export interface ChromeStore {
  latest(): Promise<string>;
  installed(): Promise<{ version: string; executablePath: string }[]>;
  install(version: string): Promise<string>;
  remove(version: string): Promise<void>;
  /** Dọn phần tải dở của lần chạy trước. */
  cleanPartial(): void;
}

const LOOKUP_TIMEOUT_MS = 20_000;
/** Không nhận thêm byte nào (hoặc giải nén) lâu chừng này là coi như hỏng; thư viện tải không tự đặt hạn. */
const STALL_TIMEOUT_MS = 60_000;
const UNPACK_TIMEOUT_MS = 10 * 60_000;

/** Chạy `work`; ném lỗi nếu quá `ms` mà không có tiến triển. `work` gọi `alive(hạn mới)` mỗi khi có tiến triển. */
export async function withStallTimeout<T>(
  ms: number,
  message: string,
  work: (alive: (next?: number) => void) => Promise<T>,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  let fail!: (e: Error) => void;
  const stalled = new Promise<never>((_, reject) => (fail = reject));
  let over = false;
  const alive = (next = ms) => {
    // Tiến triển đến muộn không được đặt lại đồng hồ.
    if (over) return;
    clearTimeout(timer);
    timer = setTimeout(() => fail(new Error(message)), next);
  };
  alive();
  try {
    return await Promise.race([work(alive), stalled]);
  } finally {
    over = true;
    clearTimeout(timer);
  }
}

export function chromeStore(cacheDir: string): ChromeStore {
  const platform = detectBrowserPlatform();
  if (!platform) throw new Error("Hệ điều hành này chưa có bản Chrome phù hợp");
  const browser = Browser.CHROME;
  return {
    latest: () =>
      withStallTimeout(
        LOOKUP_TIMEOUT_MS,
        "hết giờ khi hỏi bản Chrome mới nhất",
        () => resolveBuildId(browser, platform, "stable"),
      ),
    async installed() {
      const all = await getInstalledBrowsers({ cacheDir });
      const compare = getVersionComparator(browser);
      return all
        .filter((b) => b.browser === browser && existsSync(b.executablePath))
        .map((b) => ({ version: b.buildId, executablePath: b.executablePath }))
        .sort((a, b) => compare(b.version, a.version));
    },
    install: (buildId) =>
      withStallTimeout(
        STALL_TIMEOUT_MS,
        "tải Chrome bị đứng giữa chừng",
        async (alive) => {
          const { executablePath } = await install({
            browser,
            buildId,
            cacheDir,
            platform,
            downloadProgressCallback: (got, total) =>
              alive(got >= total ? UNPACK_TIMEOUT_MS : STALL_TIMEOUT_MS),
          });
          return executablePath;
        },
      ),
    remove: (buildId) => uninstall({ browser, buildId, cacheDir, platform }),
    cleanPartial() {
      const dir = join(cacheDir, browser);
      if (!existsSync(dir)) return;
      for (const name of readdirSync(dir))
        if (name.startsWith(".install-tmp-"))
          rmSync(join(dir, name), { recursive: true, force: true });
    },
  };
}

export interface ResolvedChrome {
  version: string;
  executablePath: string;
}

/**
 * Bản mới nhất, tải về nếu thiếu. Không hỏi hoặc không tải được (mất mạng) thì dùng bản mới nhất đã có và nói rõ;
 * chưa có bản nào thì báo lỗi.
 */
export async function ensureLatestChrome(
  store: ChromeStore,
  log: (line: string) => void,
): Promise<ResolvedChrome> {
  const cached = await store.installed();
  try {
    const version = await store.latest();
    const have = cached.find((c) => c.version === version);
    if (have) return have;
    log(`Đang tải Chrome ${version} (bản ổn định mới nhất)…`);
    return { version, executablePath: await store.install(version) };
  } catch (e) {
    const fallback = cached[0];
    if (!fallback) throw e;
    log(
      `CẢNH BÁO: chưa lấy được Chrome mới nhất (${(e as Error).message}); tạm dùng bản đã tải ${fallback.version}.`,
    );
    return fallback;
  }
}

/** Xoá các bản cũ và phần tải dở sau khi bản mới đã chạy được. Tệp còn bị khoá (Windows) thì để lần sau. */
export async function removeOldChrome(
  store: ChromeStore,
  keep: string,
  log: (line: string) => void,
): Promise<void> {
  try {
    store.cleanPartial();
  } catch (e) {
    log(`Chưa dọn được phần tải dở: ${(e as Error).message}`);
  }
  for (const { version } of await store.installed()) {
    if (version === keep) continue;
    try {
      await store.remove(version);
    } catch (e) {
      log(`Chưa xoá được Chrome cũ ${version}: ${(e as Error).message}`);
    }
  }
}

/**
 * Ghi tuỳ chọn của hồ sơ Chrome riêng, phải làm trước khi mở Chrome:
 * - mức zoom mặc định, như Cài đặt → Giao diện → Thu phóng trang (Chrome lưu theo thang log cơ số 1,2); mức người dùng tự
 *   chỉnh bằng Ctrl +/- cho từng trang vẫn được giữ;
 * - không mời lưu mật khẩu: hồ sơ này chỉ cần phiên đăng nhập, không cần giữ mật khẩu.
 */
export function preparePreferences(profileDir: string, percent: number): void {
  const dir = join(profileDir, "Default");
  const file = join(dir, "Preferences");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const prefs = readPreferences(file);
  const partition = (prefs.partition ?? {}) as Record<string, unknown>;
  prefs.partition = {
    ...partition,
    default_zoom_level: { x: Math.log(percent / 100) / Math.log(1.2) },
  };
  prefs.credentials_enable_service = false;
  // Ghi tệp tạm rồi đổi tên: bị tắt giữa chừng cũng không để lại tệp cụt.
  writeFileSync(`${file}.tmp`, JSON.stringify(prefs), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

/** Tệp thiếu, rỗng hoặc hỏng thì bắt đầu lại từ trống (Chrome cũng làm vậy); phiên đăng nhập nằm ở tệp khác nên không mất. */
function readPreferences(file: string): Record<string, unknown> {
  if (!existsSync(file)) return {};
  try {
    const value: unknown = JSON.parse(readFileSync(file, "utf-8"));
    return typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
