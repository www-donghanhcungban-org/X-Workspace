import { createHash } from "node:crypto";
import { mkdirSync, rmdirSync, rmSync } from "node:fs";
import { connect, createServer, type Server } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

/** Mỗi thư mục dữ liệu một Companion. Windows không có socket dạng tệp nên dùng ống đặt tên. */
export function instanceAddress(
  home: string,
  platform: NodeJS.Platform = process.platform,
): string {
  if (platform !== "win32") return join(home, "control.sock");
  const id = createHash("sha256").update(home.toLowerCase()).digest("hex");
  return `\\\\.\\pipe\\xw-companion-${id.slice(0, 16)}`;
}

/** Có Companion đang nghe thì nhờ nó đưa cửa sổ lên. Phân biệt socket cũ và đường dẫn chưa có. */
function ask(address: string): Promise<"shown" | "stale" | "absent"> {
  return new Promise((resolve, reject) => {
    const socket = connect(address);
    socket.once("connect", () => socket.end("show\n", () => resolve("shown")));
    socket.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ECONNREFUSED") resolve("stale");
      else if (error.code === "ENOENT") resolve("absent");
      else reject(error);
    });
  });
}

function listen(address: string, server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(address, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

// Chỉ một tiến trình được kiểm lại và dọn socket cũ. Không xoá khoá của
// tiến trình khác khi hết hạn chờ vì nó vẫn có thể đang mở socket.
async function recoverSocket(
  address: string,
  server: Server,
): Promise<boolean> {
  const lock = address + ".recover";
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      mkdirSync(lock, { mode: 0o700 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      await delay(25);
      if ((await ask(address)) === "shown") return false;
      continue;
    }
    try {
      const result = await ask(address);
      if (result === "shown") return false;
      if (result === "stale") rmSync(address, { force: true });
      try {
        await listen(address, server);
      } catch (error) {
        // Một lần khởi động mới có thể đã nghe ngay sau khi xoá.
        if (
          (error as NodeJS.ErrnoException).code === "EADDRINUSE" &&
          (await ask(address)) === "shown"
        )
          return false;
        throw error;
      }
      return true;
    } finally {
      rmdirSync(lock);
    }
  }
  throw new Error(
    "Không thể dọn socket. Hãy kiểm tra xem Companion còn chạy không.",
  );
}

/** Hệ điều hành cắt cụt đường dẫn socket dài hơn chừng này (Linux 107 byte, macOS 103). */
const MAX_SOCKET_PATH = 100;

/**
 * Giữ chỗ "đang chạy". Trả null khi đã có Companion khác (nó được nhờ đưa cửa sổ lên); ngược lại trả hàm nhả chỗ. Kênh này
 * chỉ có một việc là gọi cửa sổ lên, không nhận lệnh nào khác.
 */
export async function claimInstance(
  address: string,
  onShow: () => void,
): Promise<(() => void) | null> {
  const pipe = address.startsWith("\\\\");
  // Không gọi được cửa sổ thì vẫn chạy; khoá hồ sơ của Chrome còn chặn bản thứ hai.
  if (!pipe && Buffer.byteLength(address) > MAX_SOCKET_PATH)
    return () => undefined;
  const server = createServer((socket) => {
    socket.on("error", () => undefined);
    socket.once("data", (data) => {
      if (data.toString().startsWith("show")) onShow();
      socket.end();
    });
  });
  // Nghe trước rồi mới hỏi: hỏi trước thì hai bản khởi động cùng lúc đều tưởng mình là bản đầu.
  try {
    await listen(address, server);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EADDRINUSE") throw e;
    if ((await ask(address)) === "shown") return null;
    // Lần chạy trước bị tắt ngang để lại tệp socket không ai nghe.
    if (pipe) await listen(address, server);
    else if (!(await recoverSocket(address, server))) return null;
  }
  server.unref();
  return () => void server.close();
}
