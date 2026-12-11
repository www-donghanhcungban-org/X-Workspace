import { createServer } from "node:http";
import { createHandler, loadConfig } from "./proxy.ts";

// Chạy: `pnpm auth` sau reverse proxy có TLS (cookie `__Host-` cần HTTPS). Biến môi trường: OAUTH_CLIENT_ID,
// OAUTH_CLIENT_SECRET (kho bí mật của nơi chạy, không commit), SITE_ORIGIN, ADMIN_USERS; tuỳ chọn AUTH_PORT,
// AUTH_HOST, AUTH_RATE_LIMIT. Callback URL đăng ký ở OAuth App: https://<proxy>/callback.
// BẮT BUỘC đặt AUTH_TRUST_PROXY=1 khi chạy sau reverse proxy (proxy phải ghi địa chỉ khách vào cuối X-Forwarded-For).
// Không đặt thì mọi khách có chung địa chỉ socket của proxy = chung một khoá: 10 yêu cầu/phút của cả thế giới,
// quản trị viên bị khoá ngoài chỉ vì người lạ gọi /auth. Không đặt khi KHÔNG có proxy (khách tự đặt được header).
const handler = createHandler(loadConfig(process.env));
const port = Number(process.env.AUTH_PORT ?? "8787");
const host = process.env.AUTH_HOST ?? "127.0.0.1";

createServer((req, res) => {
  // Lời hứa bị từ chối không được thành unhandled rejection (Node thoát tiến trình): trả 500 và ghi log.
  handler(req, res).catch((err: unknown) => {
    console.error("auth proxy: lỗi không lường trước", err instanceof Error ? err.message : err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
    }
    res.end("lỗi máy chủ");
  });
}).listen(port, host, () => {
  console.log(`auth proxy: http://${host}:${port}`);
});
