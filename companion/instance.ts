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

/**
 * Giữ chỗ "đang chạy". Trả null khi đã có Companion khác (nó được nhờ đưa cửa sổ lên); ngược lại trả hàm nhả chỗ. Kênh này
 * chỉ có một việc là gọi cửa sổ lên, không nhận lệnh nào khác.
 */
export async function claimInstance(
  address: string,
  onShow: () => void,
): Promise<(() => void) | null> {
  if (await ask(address)) return null;
  // Lần chạy trước bị tắt ngang để lại tệp socket không ai nghe.
  if (!address.startsWith("\\\\")) rmSync(address, { force: true });
  const server = createServer((socket) => {
    socket.on("error", () => undefined);
    socket.once("data", (data) => {
      if (data.toString().startsWith("show")) onShow();
      socket.end();
    });
  });
  await listen(address, server);
  server.unref();
  return () => void server.close();
}
