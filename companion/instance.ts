import { claimFile } from "./instance-file.ts";
import { createHash } from "node:crypto";
import { rmSync } from "node:fs";
import { connect, createServer, type Server } from "node:net";
import { join } from "node:path";

/** Mỗi thư mục dữ liệu một Companion. Windows không có socket dạng tệp nên dùng ống đặt tên. */
export function instanceAddress(
  home: string,
  platform: NodeJS.Platform = process.platform,
): string {
  if (platform !== "win32") return join(home, "control.sock");
  const id = createHash("sha256").update(home.toLowerCase()).digest("hex");
  return `\\\\.\\pipe\\xw-companion-${id.slice(0, 16)}`;
}

/** Có Companion đang nghe thì nhờ nó đưa cửa sổ lên. Không ai nghe thì trả false. */
function ask(address: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(address);
    socket.once("connect", () => socket.end("show\n", () => resolve(true)));
    socket.once("error", () => resolve(false));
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
    if (
      !pipe &&
      process.platform === "linux" &&
      (e as NodeJS.ErrnoException).code === "EPERM"
    )
      return claimFile(address, onShow);
    if ((e as NodeJS.ErrnoException).code !== "EADDRINUSE") throw e;
    if (await ask(address)) return null;
    // Lần chạy trước bị tắt ngang để lại tệp socket không ai nghe.
    if (!pipe) rmSync(address, { force: true });
    await listen(address, server);
  }
  server.unref();
  return () => void server.close();
}
