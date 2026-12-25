// Server xem prototype frontend: chỉ loopback, chỉ tệp tĩnh, không DB và không có route /v1.
// Phục vụ đúng index.html/app.css/app.js của sản phẩm; /notes.js trỏ sang boot.js để cài giả lập ở tầng fetch.
// Thư mục prototype/ không nằm trong FILES của scripts/build.ts nên bản dựng không chứa mã giả lập.
import { readFileSync } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export const DEFAULT_PORT = 4173;
const LOOPBACK = "127.0.0.1";
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

// Đường dẫn từ trình duyệt chỉ dùng làm khoá tra bảng, không bao giờ làm đường dẫn tệp.
const assets = new Map<string, { source: URL; mime: string }>(
  (
    [
      ["/", "../src/notes-ui/index.html", "text/html"],
      ["/notes.css", "../src/notes-ui/app.css", "text/css"],
      ["/notes.js", "./boot.js", "text/javascript"],
      ["/app.js", "../src/notes-ui/app.js", "text/javascript"],
      ["/prototype/mock-api.js", "./mock-api.js", "text/javascript"],
      ["/prototype/prototype.css", "./prototype.css", "text/css"],
    ] as const
  ).map(([path, file, mime]) => [path, { source: new URL(file, import.meta.url), mime }]),
);

function send(
  res: ServerResponse,
  status: number,
  mime: string,
  content: Buffer | string,
  head = false,
): void {
  const data = Buffer.from(content);
  res.writeHead(status, {
    "content-type": `${mime}; charset=utf-8`,
    "content-length": data.length,
    "cache-control": "no-store",
    "content-security-policy": CSP,
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  });
  res.end(head ? undefined : data);
}

// Chỉ nhận tên loopback ở header Host: trang web khác trỏ DNS về 127.0.0.1 (DNS rebinding) không đọc được prototype.
function loopbackHost(host: string | undefined, port: number): boolean {
  return [`${LOOPBACK}:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(host ?? "");
}

export function createPrototypeServer(): Server {
  const server = createServer((req, res) => {
    const head = req.method === "HEAD";
    if (!loopbackHost(req.headers.host, (server.address() as AddressInfo).port)) {
      send(res, 421, "text/plain", "Prototype chỉ phục vụ trên loopback.", head);
      return;
    }
    let path: string;
    try {
      path = new URL(req.url ?? "/", "http://localhost").pathname;
    } catch {
      send(res, 400, "text/plain", "URL không hợp lệ.", head);
      return;
    }
    if (req.method !== "GET" && !head) {
      send(res, 405, "text/plain", "Prototype chỉ có GET và HEAD.");
      return;
    }
    if (path === "/healthz") {
      send(res, 200, "application/json", JSON.stringify({ status: "ok", mode: "prototype" }), head);
      return;
    }
    const asset = assets.get(path);
    if (!asset) {
      send(res, 404, "text/plain", "Không có trong prototype.", head);
      return;
    }
    // Đọc lại mỗi lần: sửa giao diện rồi tải lại trang là thấy, không cần khởi động lại.
    send(res, 200, asset.mime, readFileSync(asset.source), head);
  });
  return server;
}

export function portFromEnv(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.PORT;
  if (raw === undefined || raw === "") return DEFAULT_PORT;
  if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 65535) {
    throw new Error("PORT phải là số nguyên trong 1…65535");
  }
  return Number(raw);
}

if (import.meta.main) {
  const server = createPrototypeServer();
  server.listen(portFromEnv(), LOOPBACK, () => {
    const { port } = server.address() as AddressInfo;
    console.log(`Prototype (dữ liệu mẫu, không backend): http://${LOOPBACK}:${port}/`);
  });
}
