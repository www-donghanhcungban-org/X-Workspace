// Sửa lỗi Excel không mở được file có đường dẫn quá 259 ký tự trên máy Windows cài dự án.
//   auto (postinstall): quét ngầm, chỉ tạo lối tắt C:\XL\NNN — không đổi tên, không chặn và không làm hỏng `npm ci`
//   fix               : xem trước, hỏi xác nhận rồi mới đổi tên / tạo lối tắt
//   undo              : hoàn tác lần sửa gần nhất
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const script = fileURLToPath(
  new URL("./excel-long-paths.ps1", import.meta.url),
);

/** Tự chạy khi cài chỉ trên máy Windows của người dùng, không ở CI, và tắt được bằng XW_SKIP_EXCEL_PATHS=1. */
export function shouldAutoRun(platform, env) {
  return platform === "win32" && !env.CI && env.XW_SKIP_EXCEL_PATHS !== "1";
}

export function powershellArgs(mode) {
  const args = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script];
  if (mode === "auto") args.push("-Auto");
  if (mode === "undo") args.push("-Undo");
  return args;
}

function main(mode) {
  if (mode === "auto") {
    if (!shouldAutoRun(process.platform, process.env)) return 0;
    const child = spawn("powershell.exe", powershellArgs(mode), {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    // Thiếu PowerShell thì bỏ qua: tiện ích phụ không được làm hỏng bước cài.
    child.on("error", (e) =>
      console.warn(`Bỏ qua quét đường dẫn Excel: ${e.message}`),
    );
    child.unref();
    console.log(
      "Đang quét ngầm file Excel có đường dẫn quá dài (chỉ tạo lối tắt C:\\XL). Hoàn tác: npm run excel:undo. Tắt: XW_SKIP_EXCEL_PATHS=1",
    );
    return 0;
  }
  if (mode !== "fix" && mode !== "undo") {
    console.error("Dùng: node scripts/excel-long-paths.mjs auto|fix|undo");
    return 2;
  }
  if (process.platform !== "win32") {
    console.error("Lệnh này chỉ chạy trên Windows.");
    return 1;
  }
  const r = spawnSync("powershell.exe", powershellArgs(mode), {
    stdio: "inherit",
  });
  return r.status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = main(process.argv[2]);
