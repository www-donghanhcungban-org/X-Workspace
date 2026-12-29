import { mkdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { emitKeypressEvents } from "node:readline";

import { chromeStore, ensureLatestChrome, removeOldChrome } from "./chrome.ts";
import { ConfigError, parseConfig, USAGE, type ProxyConfig } from "./config.ts";
import { claimInstance, instanceAddress } from "./instance.ts";
import { ROLE_LABEL, Shared } from "./routines.ts";
import { startSession, type Session } from "./session.ts";
import {
  readSettings,
  toRemember,
  withSaved,
  writeSettings,
} from "./settings.ts";

const CHROME_CHECK_MS = 6 * 3_600_000;
/** Cửa sổ sập ngay sau khi mở thì mở lại cũng vô ích. */
const MIN_SESSION_MS = 5 * 60_000;
const PAUSE_MESSAGE = {
  paused: "Đã tạm dừng tất cả.",
  resumed: "Chạy tiếp tất cả.",
  held: "Các cửa sổ đang dừng riêng; bấm Tiếp tục ở từng cửa sổ.",
} as const;

const log = (line: string) =>
  console.log(`${new Date().toLocaleTimeString("vi-VN")}  ${line}`);

/** Việc hỏi và tải Chrome cũng phải đi qua proxy. Thư viện tải đọc proxy từ biến môi trường. */
async function routeDownloads(proxy: ProxyConfig) {
  // Thiếu gói này thì thư viện tải lặng lẽ nối thẳng, nên nạp thử trước.
  await import("proxy-agent");
  const url = new URL(proxy.server);
  url.username = encodeURIComponent(proxy.username ?? "");
  url.password = encodeURIComponent(proxy.password ?? "");
  // `socks5h`: để proxy phân giải tên miền, không tra DNS ở máy này.
  const value = url.href.replace(/^socks5:/, "socks5h:");
  for (const name of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY"]) {
    delete process.env[name.toLowerCase()];
    if (name === "NO_PROXY") delete process.env[name];
    else process.env[name] = value;
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log(USAGE);
    return;
  }
  const home = join(homedir(), ".x-workspace", "companion");
  const settingsFile = join(home, "settings.json");
  const typed = args.filter((a) => a !== "--reset");
  const forget = typed.length < args.length;
  if (forget && typed.length === 0) {
    rmSync(settingsFile, { force: true });
    console.log("Đã quên các tuỳ chọn đã nhớ.");
    return;
  }
  // Kèm tuỳ chọn khác thì chỉ ghi đè sau khi đã giữ được chỗ: đang có bản chạy thì không mất gì.
  const saved = forget ? {} : readSettings(settingsFile);
  const merged = withSaved(saved, typed, process.env);
  // Hồ sơ Chrome chứa phiên đăng nhập: chỉ chủ máy đọc được.
  const profileDir = join(home, "profile");
  mkdirSync(profileDir, { recursive: true, mode: 0o700 });
  let session: Session | null = null;
  const release = await claimInstance(instanceAddress(home), () => {
    void session?.show();
  });
  if (!release) {
    console.log(
      "Companion đang chạy rồi: đã gọi các cửa sổ lên. Muốn đổi tuỳ chọn thì tắt nó trước.",
    );
    return;
  }
  // Mọi đường thoát đều đi qua `process.exit`: không nhả thì tệp socket còn lại cho lần sau.
  process.on("exit", release);
  // Kiểm sau khi hỏi bản đang chạy: gọi cửa sổ lên không cần gõ lại những gì không được nhớ.
  let config;
  try {
    config = parseConfig(merged, process.env);
    writeSettings(settingsFile, toRemember(merged, saved, process.env));
  } catch (error) {
    if (forget)
      console.error("Chưa quên các tuỳ chọn cũ. Chạy --reset riêng để xoá.");
    throw error;
  }
  if (config.proxy) await routeDownloads(config.proxy);
  const store = chromeStore(join(home, "chrome"));
  const shared = new Shared();

  let quitting = false;
  const quit = () => {
    if (quitting) process.exit(130);
    quitting = true;
    log("Đang dừng… (bấm lần nữa để thoát ngay)");
    session?.stop();
  };
  process.on("SIGINT", quit);
  process.on("SIGTERM", quit);
  if (process.stdin.isTTY) {
    emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.on(
      "keypress",
      (_, key: { name?: string; ctrl?: boolean }) => {
        if (key.name === "q" || (key.ctrl && key.name === "c")) quit();
        if (key.name === "p" && session)
          log(PAUSE_MESSAGE[session.togglePause()]);
      },
    );
  }

  log(`Các cửa sổ: ${config.roles.map((r) => ROLE_LABEL[r]).join(", ")}`);
  log(
    "Agent chỉ soạn nháp; gửi tin luôn do bạn bấm. Phím: p tạm dừng hoặc chạy tiếp, q thoát.",
  );

  /** Không còn cửa sổ nào cần chạy: đủ số lượt, hoặc người đã tự đóng. */
  const enough = () =>
    config.roles.every(
      (_, i) =>
        shared.closedByUser.has(i + 1) ||
        (shared.cycles.get(i + 1) ?? 0) >= (config.maxCycles ?? Infinity),
    );
  log(
    config.proxy
      ? `Mọi kết nối đi qua proxy ${config.proxy.server}; proxy hỏng thì dừng, không nối thẳng.`
      : "Không dùng proxy: nối thẳng.",
  );
  while (!quitting) {
    const chrome = await ensureLatestChrome(store, log);
    if (quitting) break;
    log(`Dùng Chrome ${chrome.version}`);
    const openedAt = Date.now();
    let checking = false;
    let updating = false;
    const current = startSession({
      config,
      executablePath: chrome.executablePath,
      profileDir,
      shared,
      log,
      noSandbox: process.env.XW_COMPANION_NO_SANDBOX === "1",
      onOpen: () => removeOldChrome(store, chrome.version, log),
    });
    session = current;
    // Chạy nhiều ngày vẫn phải theo kịp bản mới. Tải xong mới mở lại, để mạng hỏng không làm mất các cửa sổ đang chạy.
    const update = async () => {
      if (checking || updating) return;
      checking = true;
      try {
        const version = await store.latest();
        if (version === chrome.version) return;
        log(`Có Chrome ${version}; đang tải trong lúc các cửa sổ vẫn làm.`);
        await store.install(version);
        updating = true;
        log("Đã tải xong; sẽ mở lại khi các cửa sổ xong lượt.");
        current.drain();
      } catch (e) {
        log(`Chưa cập nhật được Chrome: ${(e as Error).message}`);
      } finally {
        checking = false;
      }
    };
    const watch = setInterval(() => void update(), CHROME_CHECK_MS);
    let crashed = false;
    try {
      const r = await current.done;
      crashed = r.crashed;
      log(`Xong ${r.cycles} lượt, ${r.needsHuman} lượt có việc chờ người.`);
    } finally {
      clearInterval(watch);
      session = null;
    }
    if (enough() || !(updating || crashed)) break;
    if (crashed && Date.now() - openedAt < MIN_SESSION_MS)
      throw new Error("cửa sổ Chrome bị sập ngay sau khi mở");
  }
}

main().then(
  () => process.exit(0),
  (e: unknown) => {
    if (e instanceof ConfigError) console.error(e.message);
    else {
      const message = e instanceof Error ? e.message : String(e);
      console.error(`Companion dừng vì lỗi: ${message}`);
      if (/ProcessSingleton|already in use|profile.*in use/i.test(message))
        console.error("Có một Companion khác đang chạy; hãy đóng nó trước.");
    }
    process.exit(1);
  },
);
