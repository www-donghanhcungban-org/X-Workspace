// Chỉ dùng trong gói Windows. Không ghép thông tin người dùng vào lệnh shell.
import { createInterface } from "node:readline/promises";
import { spawn } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { readSettings } from "../companion/settings.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ask = createInterface({ input: process.stdin, output: process.stdout });
const args = [resolve(root, "companion/main.ts"), "--dock"];
try {
  const saved = readSettings(
    resolve(homedir(), ".x-workspace/companion/settings.json"),
  );
  console.log(
    "X-Workspace Dock   /   Companion\nChỉ dùng với máy chủ anh tin cậy. Anh quyết định gửi tin trong Chrome.",
  );
  const url = (
    await ask.question(
      saved.url
        ? "URL workspace (Enter để dùng lại) > "
        : "Dán URL trang Tổng quan của workspace > ",
    )
  ).trim();
  if (url) args.push("--url=" + url);
  if (url || saved.url) {
    const count = (
      await ask.question("Số cửa sổ 4–8 (Enter để giữ mặc định) > ")
    ).trim();
    if (count) args.push("--windows=" + count);
    if (!process.env.XW_COMPANION_PROXY) {
      console.log(
        "Máy chủ xa cần proxy. Nếu proxy có mật khẩu, dùng biến XW_COMPANION_PROXY.",
      );
      const proxy = (
        await ask.question("Proxy không kèm mật khẩu (Enter giữ cấu hình) > ")
      ).trim();
      if (proxy) {
        const address = new URL(proxy);
        if (address.password || address.username) throw new Error();
        args.push("--proxy=" + proxy);
      }
    }
  }
} catch {
  console.error(
    "Không nhận được cấu hình hợp lệ. Không nhập mật khẩu vào ô proxy.",
  );
  process.exitCode = 1;
} finally {
  ask.close();
}
if (!process.exitCode) {
  const child = spawn(process.execPath, args, {
    cwd: root,
    stdio: "inherit",
    shell: false,
  });
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
  child.on("error", () => {
    process.exitCode = 1;
  });
}
