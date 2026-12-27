import { spawn } from "node:child_process";
import { resolve, dirname } from "node:path";
import type { Readable, Writable } from "node:stream";
import type { Snapshot } from "./dock.ts";

const LIMIT = 16 * 1024;
export function dockEnv(env: NodeJS.ProcessEnv) {
  return {
    NODE_ENV: "production" as const,
    SystemRoot: env.SystemRoot,
    WINDIR: env.WINDIR,
    TEMP: env.TEMP,
    TMP: env.TMP,
  };
}

/** Dòng quá dài hoặc JSON lỗi làm đóng kênh. Khi ống đầy chỉ giữ ảnh trạng thái cuối. */
export function transport(
  input: Readable,
  output: Writable,
  receive: (raw: unknown) => void,
  close: () => void,
) {
  let buffer = Buffer.alloc(0),
    blocked = false,
    closed = false,
    next: string | undefined;
  const end = () => {
    if (!closed) {
      closed = true;
      close();
    }
  };
  const send = (line: string) => {
    if (!closed) blocked = !output.write(line);
  };
  output.on("drain", () => {
    blocked = false;
    if (next) {
      const s = next;
      next = undefined;
      send(s);
    }
  });
  input.on("error", end).on("end", end);
  output.on("error", end);
  input.on("data", (chunk: Buffer) => {
    if (closed) return;
    let offset = 0;
    while (offset < chunk.length) {
      const nl = chunk.indexOf(10, offset),
        stop = nl < 0 ? chunk.length : nl;
      if (buffer.length + stop - offset > LIMIT) return end();
      buffer = Buffer.concat([buffer, chunk.subarray(offset, stop)]);
      if (nl < 0) return;
      try {
        receive(JSON.parse(buffer.toString("utf8")));
      } catch {
        return end();
      }
      buffer = Buffer.alloc(0);
      offset = nl + 1;
    }
  });
  return (state: Snapshot) => {
    const line = JSON.stringify(state) + "\n";
    if (closed) return;
    if (Buffer.byteLength(line) > LIMIT) return end();
    if (blocked) next = line;
    else send(line);
  };
}

export function launchDock(receive: (raw: unknown) => void, ended: () => void) {
  // Chỉ được gọi từ companion/main.ts. Không tìm exe qua PATH hoặc thư mục hiện tại.
  const exe = resolve(
    dirname(process.argv[1]!),
    "../dock/target/release/x-workspace-dock.exe",
  );
  const child = spawn(exe, ["--stdio"], {
    shell: false,
    windowsHide: true,
    env: dockEnv(process.env),
    stdio: ["pipe", "pipe", "ignore"],
  });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    child.stdin.end();
    if (child.exitCode === null && !child.killed) child.kill();
    ended();
  };
  child.once("error", close).once("exit", close);
  const write = transport(child.stdout, child.stdin, receive, close);
  return { write, close };
}
