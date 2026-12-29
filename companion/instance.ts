import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  statSync,
  readdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { connect, createServer, type Server } from "node:net";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const WINDOWS_CONTROL = "control.windows";

/** Windows dùng thư mục hồ sơ riêng thay cho tên pipe chung toàn máy. */
export function instanceAddress(
  home: string,
  platform: NodeJS.Platform = process.platform,
): string {
  return join(home, platform === "win32" ? WINDOWS_CONTROL : "control.sock");
}

// Khoá ghi tồn tại suốt vòng đời chủ, Windows tự nhả nếu tiến trình chết.
// Tệp yêu cầu rỗng, tên gắn với đúng phiên chủ. Chỉ đọc mã phiên từ tệp .owner.
async function claimWindows(address: string, onShow: () => void) {
  const { DatabaseSync } = await import("node:sqlite");
  const inbox = address + ".requests";
  mkdirSync(inbox, { recursive: true, mode: 0o700 });
  const lock = new DatabaseSync(address + ".lock");
  const ownerFile = address + ".owner";
  const owner = randomUUID();
  let request: string | undefined;
  try {
    for (let attempt = 0; ; attempt++) {
      // Chỉ chủ đích danh tiêu thụ tệp. Không tính lỗi truy cập là đã nhận.
      if (request && !statSync(request, { throwIfNoEntry: false })) {
        lock.close();
        return null;
      }
      try {
        lock.exec("BEGIN IMMEDIATE");
        break;
      } catch (error) {
        if ((error as { errcode?: number }).errcode !== 5) throw error;
      }
      if (attempt >= 100)
        throw new Error("Companion chưa xác nhận yêu cầu hiện cửa sổ.");
      let current = "";
      try {
        current = readFileSync(ownerFile, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      // Chủ có thể vừa lấy khoá, chưa ghi xong mã phiên.
      if (
        /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(current) &&
        !request?.startsWith(join(inbox, current + "."))
      ) {
        if (request) rmSync(request, { force: true });
        const file = join(inbox, current + "." + randomUUID() + ".show");
        writeFileSync(file, "", { flag: "wx", mode: 0o600 });
        request = file;
      }
      await delay(50);
    }
    if (request) rmSync(request, { force: true });
    writeFileSync(ownerFile, owner, { mode: 0o600 });
  } catch (error) {
    lock.close();
    if (request) rmSync(request, { force: true });
    throw error;
  }

  const received = new Set<string>();
  const poll = setInterval(() => {
    let names: string[];
    try {
      names = readdirSync(inbox);
    } catch {
      return;
    }
    for (const name of names) {
      if (
        !name.startsWith(owner + ".") ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.show$/.test(
          name.slice(owner.length + 1),
        )
      )
        continue;
      if (!received.has(name)) {
        onShow();
        received.add(name);
      }
      try {
        unlinkSync(join(inbox, name));
        received.delete(name);
      } catch {
        // Windows có thể vẫn đang đóng tệp của tiến trình gửi. Thử lại lượt sau.
        continue;
      }
    }
  }, 250);
  poll.unref();
  return () => {
    clearInterval(poll);
    if (lock.isOpen) lock.close();
  };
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

// Tuần tự hóa cả bind → listen lẫn dọn socket. Khóa ghi SQLite nằm ở
// hệ điều hành và tự nhả khi tiến trình chết. Không xóa tệp khóa vì một
// tiến trình khác có thể đã mở cùng inode để chờ.
async function claimSocket(address: string, server: Server): Promise<boolean> {
  const { DatabaseSync } = await import("node:sqlite");
  const lock = new DatabaseSync(address + ".lock");
  try {
    for (let attempt = 0; attempt < 40; attempt++) {
      try {
        lock.exec("BEGIN IMMEDIATE");
      } catch (error) {
        // SQLITE_BUSY. Chờ bất đồng bộ để lượt khác cùng tiến trình tiếp tục.
        if ((error as { errcode?: number }).errcode !== 5) throw error;
        await delay(25);
        continue;
      }
      const result = await ask(address);
      if (result === "shown") return false;
      if (result === "stale") rmSync(address, { force: true });
      await listen(address, server);
      return true;
    }
    throw new Error(
      "Không thể dọn socket. Hãy kiểm tra xem Companion còn chạy không.",
    );
  } finally {
    lock.close();
  }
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
  if (basename(address) === WINDOWS_CONTROL)
    return claimWindows(address, onShow);
  // Không gọi được cửa sổ thì vẫn chạy; khoá hồ sơ của Chrome còn chặn bản thứ hai.
  if (Buffer.byteLength(address) > MAX_SOCKET_PATH) return () => undefined;
  const server = createServer((socket) => {
    socket.on("error", () => undefined);
    socket.once("data", (data) => {
      if (data.toString().startsWith("show")) onShow();
      socket.end();
    });
  });
  if (!(await claimSocket(address, server))) return null;
  server.unref();
  return () => void server.close();
}
