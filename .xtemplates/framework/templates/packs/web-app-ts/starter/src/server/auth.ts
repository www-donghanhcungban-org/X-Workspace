// Đăng nhập bằng email và mật khẩu. Tổ chức và vai trò do ứng dụng giữ (`members`), không dùng plugin organization: gói chưa gửi
// email nên lời mời chưa xác minh được chủ hộp thư.
import "server-only";
import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { type Db, getDb } from "./db.ts";

const local = globalThis as { devAuthKey?: string };

function signingKey(): string {
  const key = process.env.BETTER_AUTH_SECRET;
  if (key && key.length >= 32) return key;
  if (process.env.NODE_ENV === "production") throw new Error("BETTER_AUTH_SECRET phải có ít nhất 32 ký tự");
  local.devAuthKey ??= randomBytes(32).toString("hex");
  return local.devAuthKey;
}

const errorCode = (details: unknown[]): string | undefined =>
  details.flatMap((item) => (item instanceof Error && "code" in item ? [String(item.code)] : []))[0];

export function createAuth(db: Db) {
  const production = process.env.NODE_ENV === "production";
  const baseURL = process.env.BETTER_AUTH_URL;
  if (production && !baseURL) throw new Error("Thiếu BETTER_AUTH_URL (địa chỉ công khai của ứng dụng)");
  return betterAuth({
    ...(baseURL ? { baseURL } : {}),
    // Máy dev mở bằng localhost hay 127.0.0.1 đều được; production chỉ tin BETTER_AUTH_URL.
    trustedOrigins: production ? [] : ["http://localhost:*", "http://127.0.0.1:*"],
    secret: signingKey(),
    database: { db, type: "postgres" },
    telemetry: { enabled: false },
    // Chi tiết đi kèm là lỗi của cơ sở dữ liệu, có thể chứa email: chỉ ghi câu thông báo và mã lỗi.
    logger: {
      log: (level, message, ...details) =>
        console.error(JSON.stringify({ event: "auth", level, message, code: errorCode(details) })),
    },
    // Thư viện tự tắt kiểm nguồn gốc khi NODE_ENV=test; khai rõ để mọi môi trường chặn yêu cầu từ trang khác như nhau.
    advanced: { disableOriginCheck: false },
    emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 128 },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    // Lưu ở cơ sở dữ liệu để đếm đúng khi chạy nhiều tiến trình. Đếm theo địa chỉ mạng: reverse proxy phải tự đặt `x-forwarded-for`.
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: { "/sign-in/email": { window: 60, max: 5 }, "/sign-up/email": { window: 3600, max: 10 } },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
const store = globalThis as { appAuth?: Promise<Auth> | undefined };

export function getAuth(): Promise<Auth> {
  store.appAuth ??= getDb()
    .then(createAuth)
    .catch((error: unknown) => {
      store.appAuth = undefined;
      throw error;
    });
  return store.appAuth;
}
