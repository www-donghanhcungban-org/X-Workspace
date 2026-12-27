// Đăng nhập bằng email và mật khẩu. Chỉ chủ hộp thư đặt được mật khẩu, xem `inbox.ts`. Tổ chức và vai trò do ứng dụng giữ (`members`).
import "server-only";
import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { type Db, getDb } from "./db.ts";
import { confirmMailbox, deliverLink, LINK_SECONDS } from "./inbox.ts";
import { mailSettings } from "./mail.ts";
import { replaceChecked, signInLock, unlockAfterReset } from "./sign-in-lock.ts";

const local = globalThis as { devAuthKey?: string };

function signingKey(): string {
  const key = process.env.BETTER_AUTH_SECRET;
  if (key && key.length >= 32) return key;
  if (process.env.NODE_ENV === "production") throw new Error("BETTER_AUTH_SECRET phải có ít nhất 32 ký tự");
  local.devAuthKey ??= randomBytes(32).toString("hex");
  return local.devAuthKey;
}

/** Cookie chỉ chạy qua HTTPS, nên địa chỉ http ở production thì đăng nhập xong vẫn như chưa. Máy mình thì trình duyệt chấp nhận. */
function requireHttps(baseURL: string): void {
  const { protocol, hostname } = new URL(baseURL);
  if (protocol === "https:" || hostname === "localhost" || hostname === "127.0.0.1") return;
  throw new Error("BETTER_AUTH_URL phải bắt đầu bằng https://");
}

const errorCode = (details: unknown[]): string | undefined =>
  details.flatMap((item) => (item instanceof Error && "code" in item ? [String(item.code)] : []))[0];

export function createAuth(db: Db) {
  const production = process.env.NODE_ENV === "production";
  const baseURL = process.env.BETTER_AUTH_URL;
  if (production && !baseURL) throw new Error("Thiếu BETTER_AUTH_URL (địa chỉ công khai của ứng dụng)");
  if (production && baseURL) requireHttps(baseURL);
  mailSettings();
  const secret = signingKey();
  return betterAuth({
    ...(baseURL ? { baseURL } : {}),
    // Máy dev mở bằng localhost hay 127.0.0.1 đều được; production chỉ tin BETTER_AUTH_URL.
    trustedOrigins: production ? [] : ["http://localhost:*", "http://127.0.0.1:*"],
    secret,
    database: { db, type: "postgres" },
    telemetry: { enabled: false },
    // Chi tiết đi kèm là lỗi của cơ sở dữ liệu, có thể chứa email: chỉ ghi câu thông báo và mã lỗi.
    logger: {
      log: (level, message, ...details) =>
        console.error(JSON.stringify({ event: "auth", level, message, code: errorCode(details) })),
    },
    // Mặc định thư viện in nguyên lỗi ra console; ném ra để `route.ts` chỉ ghi mã lỗi.
    onAPIError: { throw: true },
    // Thư viện tự tắt kiểm nguồn gốc khi NODE_ENV=test; khai rõ để mọi môi trường chặn yêu cầu từ trang khác như nhau.
    advanced: {
      disableOriginCheck: false,
      // `__Host-` buộc cookie vào đúng tên miền này: tên miền con khác không ghi đè phiên được. Thư viện tự thêm Secure khi thấy tiền tố
      // này; tắt `useSecureCookies` vì nó chèn `__Secure-` lên trước.
      ...(production ? { useSecureCookies: false, cookiePrefix: "__Host-app" } : {}),
    },
    hooks: signInLock(db),
    databaseHooks: { account: { update: { before: replaceChecked(db) } } },
    // `/verify-password` cho người giữ phiên hỏi mật khẩu đúng hay sai mà không bị đếm. `/request-password-reset` gửi thư mà không qua
    // giới hạn theo người nhận, và trả lời nhanh chậm khác nhau tuỳ email có tài khoản hay không.
    disabledPaths: ["/verify-password", "/request-password-reset"],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      // Ai cũng khai được email của người khác, nên không nhận mật khẩu trước khi người đó mở thư.
      disableSignUp: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: LINK_SECONDS,
      sendResetPassword: ({ user, token }) => deliverLink(user.email, token),
      onPasswordReset: async ({ user }, request) => {
        await confirmMailbox(db, secret, user);
        await unlockAfterReset(db, secret, user.email, request);
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    // Lưu ở cơ sở dữ liệu để đếm đúng khi chạy nhiều tiến trình. Đếm theo địa chỉ mạng: reverse proxy phải tự đặt `x-forwarded-for`.
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: { "/sign-in/email": { window: 60, max: 5 } },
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
