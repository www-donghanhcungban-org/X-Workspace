import { randomUUID } from "node:crypto";
import {
  readlinkSync,
  symlinkSync,
  unlinkSync,
  watch,
  writeFileSync,
  existsSync,
} from "node:fs";
import { dirname, basename } from "node:path";

/**
 * Linux không hỗ trợ socket trong một số môi trường cô lập. Chỉ truyền một tín hiệu "show"
 * trong thư mục của người dùng. Không tạo cổng, không mở tệp tùy ý và không nhận lệnh Dock.
 * Liên kết là thẻ giữ chỗ nguyên tử, chỉ đọc bằng readlink, tuyệt đối không đi theo nó.
 */
export function claimFile(
  address: string,
  onShow: () => void,
): (() => void) | null {
  const marker = address + ".owner";
  const token = process.pid + "-" + randomUUID();
  const signal = address + ".show-" + token;
  const notify = () => {
    if (!existsSync(signal)) return;
    try {
      unlinkSync(signal);
    } catch {
      return;
    }
    onShow();
  };
  const watcher = watch(dirname(address), { persistent: false }, (_, name) => {
    if (name === basename(signal)) notify();
  });
  watcher.on("error", () => watcher.close());
  try {
    for (let i = 0; i < 3; i++) {
      try {
        symlinkSync(token, marker);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
        let owner: string;
        try {
          owner = readlinkSync(marker);
        } catch {
          continue;
        }
        if (!/^[1-9]\d{0,8}-[0-9a-f-]{36}$/.test(owner))
          throw new Error("Không nhận diện được khóa Companion");
        try {
          process.kill(Number(owner.split("-")[0]), 0);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
          // Chỉ thu dọn đúng thẻ của tiến trình đã thoát.
          if (readlinkSync(marker) === owner) unlinkSync(marker);
          continue;
        }
        try {
          writeFileSync(address + ".show-" + owner, "", {
            flag: "wx",
            mode: 0o600,
          });
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
        }
        watcher.close();
        return null;
      }
      return () => {
        watcher.close();
        try {
          if (readlinkSync(marker) === token) unlinkSync(marker);
        } catch {
          /* Đã nhả. */
        }
        if (existsSync(signal))
          try {
            unlinkSync(signal);
          } catch {
            /* Không còn tín hiệu. */
          }
      };
    }
    throw new Error("Không giữ được khóa Companion");
  } catch (e) {
    watcher.close();
    throw e;
  }
}
