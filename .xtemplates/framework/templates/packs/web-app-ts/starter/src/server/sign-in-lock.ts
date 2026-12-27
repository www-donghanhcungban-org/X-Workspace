// Khoá đăng nhập theo tài khoản: 10 lần thử trong 15 phút thì khoá 15 phút, dù mỗi lần đến từ một địa chỉ mạng khác.
// - Đếm trước khi so mật khẩu, bằng một câu lệnh: gửi song song không lách được.
// - Email không có tài khoản bị đếm và khoá như email có thật.
// - Thử tiếp lúc đang khoá không kéo dài khoá, nên khoá luôn tự hết.
// - Đổi mật khẩu cũng hỏi mật khẩu cũ nên ăn chung bộ đếm: người giữ phiên của người khác không đoán được nhiều hơn.
// - Thiết bị đã từng đăng nhập đúng được đếm riêng: người lạ làm khoá tài khoản thì chủ vẫn vào được từ máy quen.
// - Đặt lại mật khẩu qua hộp thư thì đếm lại từ đầu, vì các lần đoán trước là đoán mật khẩu cũ; máy vừa đặt thành máy quen.
import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import { sql } from "kysely";
import type { Db } from "./db.ts";

const MAX_ATTEMPTS = 10;
const LOCK_SECONDS = 15 * 60;
// Dọn nhiều hơn số dòng một lần thử thêm vào, nên bảng không phình mãi.
const SWEEP = 20;
// Mức dài nhất trình duyệt cho phép; mỗi lần đăng nhập đúng được tính lại từ đầu.
const DEVICE_DAYS = 400;

export const mac = (key: string, ...parts: string[]): string =>
  createHmac("sha256", key).update(JSON.stringify(parts)).digest("hex");

interface Account {
  ref: string;
  passwordHash: string;
}

async function findAccount(db: Db, key: string, address: string): Promise<Account> {
  const email = address.toLowerCase();
  const row = await db
    .selectFrom("user")
    .innerJoin("account", "account.userId", "user.id")
    .select("account.password as passwordHash")
    .where("user.email", "=", email)
    .where("account.providerId", "=", "credential")
    .executeTakeFirst();
  return { ref: mac(key, "account", email), passwordHash: String(row?.passwordHash ?? "") };
}

// Chữ ký gồm chuỗi băm mật khẩu hiện tại: đổi mật khẩu là mọi mã đã phát mất hiệu lực, nên người biết mật khẩu cũ không gom sẵn mã
// để có thêm lượt đoán. Mã không mở được phiên; lộ mã chỉ cho thêm một bộ đếm.
const signDevice = (key: string, account: Account, id: string): string =>
  `${id}.${mac(key, "device", account.ref, id, account.passwordHash)}`;

/** Bộ đếm của lần thử này: của riêng thiết bị khi mã đúng, còn lại là của tài khoản. */
function counterOf(key: string, account: Account, device: string | null | undefined): string {
  const id = /^([0-9a-f]{32})\.[0-9a-f]{64}$/.exec(device ?? "")?.[1];
  if (!device || !id || !timingSafeEqual(Buffer.from(device), Buffer.from(signDevice(key, account, id)))) return account.ref;
  return mac(key, "counter", account.ref, id);
}

/** Ghi một lần thử. Trả số giây phải đợi, hoặc 0 khi được thử. `inbox.ts` đếm thư gửi đi cũng bằng hàm này. */
export async function countAttempt(db: Db, ref: string, max = MAX_ATTEMPTS, seconds = LOCK_SECONDS): Promise<number> {
  await sql`DELETE FROM sign_in_attempts WHERE account_ref IN (
    SELECT account_ref FROM sign_in_attempts WHERE expires_at <= now() LIMIT ${SWEEP} FOR UPDATE SKIP LOCKED)`.execute(db);
  const { rows } = await sql<{ attempts: number; wait: number }>`
    INSERT INTO sign_in_attempts AS a (account_ref, attempts, expires_at)
    VALUES (${ref}, 1, now() + make_interval(secs => ${seconds}))
    ON CONFLICT (account_ref) DO UPDATE SET
      attempts = CASE WHEN a.expires_at <= now() THEN 1 ELSE least(a.attempts, ${max}) + 1 END,
      expires_at = CASE
        WHEN a.expires_at <= now() OR a.attempts + 1 = ${max} THEN now() + make_interval(secs => ${seconds})
        ELSE a.expires_at END
    RETURNING attempts, ceil(extract(epoch FROM expires_at - now()))::int AS wait`.execute(db);
  const row = rows[0];
  if (!row) throw new Error("không ghi được lần thử");
  return row.attempts <= max ? 0 : Math.max(1, row.wait);
}

/** Email của người đang đổi mật khẩu. Không đọc được phiên thì từ chối, để không có lần thử nào không bị đếm. */
async function signedInEmail(ctx: Parameters<typeof getSessionFromCtx>[0]): Promise<string> {
  const found = await getSessionFromCtx(ctx, { disableCookieCache: true, disableRefresh: true });
  if (!found) throw new APIError("UNAUTHORIZED", { code: "UNAUTHORIZED", message: "Unauthorized" });
  return found.user.email;
}

// Yêu cầu đặt lại mật khẩu vừa thành công, để bước cuối của chính yêu cầu đó phát mã máy quen.
const resets = new WeakMap<Request, string>();

export async function unlockAfterReset(db: Db, key: string, email: string, request?: Request): Promise<void> {
  const { ref } = await findAccount(db, key, email);
  await db.deleteFrom("sign_in_attempts").where("account_ref", "=", ref).execute();
  if (request) resets.set(request, email);
}

// Chuỗi băm mà mỗi yêu cầu dựa vào. Chủ có thể đặt lại mật khẩu trong lúc máy chủ đang so mật khẩu cũ, nên trước khi cho qua phải
// xem chuỗi băm còn nguyên không.
const relied = new WeakMap<object, string>();
const overtaken = () => new APIError("UNAUTHORIZED", { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" });

/** Thư viện đổi mật khẩu mà không hỏi mật khẩu cũ còn nguyên không. Ghi thay nó bằng một câu có điều kiện, rồi trả `false` để nó thôi ghi. */
export function replaceChecked(db: Db) {
  return async (
    { password }: { password?: string | null | undefined },
    ctx: { path?: string; context: { session: { user: { id: string } } | null } } | null,
  ): Promise<false | undefined> => {
    if (ctx?.path !== "/change-password" || !password) return;
    const { numUpdatedRows } = await db
      .updateTable("account")
      .set({ password, updatedAt: new Date() })
      .where("userId", "=", ctx.context.session?.user.id ?? "")
      .where("password", "=", relied.get(ctx.context) ?? "")
      .executeTakeFirst();
    if (numUpdatedRows === 0n) throw overtaken();
    relied.set(ctx.context, password);
    return false;
  };
}

export function signInLock(db: Db) {
  return {
    before: createAuthMiddleware(async (ctx) => {
      if (!["/sign-in/email", "/change-password"].includes(ctx.path)) return;
      const email: unknown = ctx.path === "/change-password" ? await signedInEmail(ctx) : ctx.body?.email;
      // Thư viện tự từ chối email không phải chuỗi hoặc có ký tự NUL, trước khi so mật khẩu.
      if (typeof email !== "string" || email.includes("\0")) return;
      const { secret, createAuthCookie } = ctx.context;
      const account = await findAccount(db, secret, email);
      relied.set(ctx.context, account.passwordHash);
      const wait = await countAttempt(db, counterOf(secret, account, ctx.getCookie(createAuthCookie("known_device").name)));
      if (wait === 0) return;
      const answer = { code: "TOO_MANY_ATTEMPTS", message: "Too many attempts for this email" };
      throw new APIError("TOO_MANY_REQUESTS", answer, { "retry-after": String(wait) });
    }),
    after: createAuthMiddleware(async (ctx) => {
      const { secret, createAuthCookie, newSession, session, returned } = ctx.context;
      const signedIn = ctx.path === "/sign-in/email" ? newSession : null;
      // Đổi mật khẩu làm mã cũ hết tác dụng, nên máy vừa đổi được phát mã mới.
      const changed = ctx.path === "/change-password" && !isAPIError(returned) ? session : null;
      const reset = ctx.request && resets.get(ctx.request);
      const email = reset ?? (signedIn ?? changed)?.user.email;
      if (!email) return;
      // Người mới khai họ tên cùng lúc đặt mật khẩu; tên đã có thì không đổi ở đây.
      const name = reset && typeof ctx.body?.name === "string" ? ctx.body.name.trim().slice(0, 120) : "";
      if (name) await db.updateTable("user").set({ name }).where("email", "=", email).where("name", "=", "").execute();
      const account = await findAccount(db, secret, email);
      if (!reset && relied.get(ctx.context) !== account.passwordHash) {
        if (newSession) await db.deleteFrom("session").where("token", "=", newSession.session.token).execute();
        throw overtaken();
      }
      // Đổi mật khẩu kèm `revokeOtherSessions`: phiên mở bằng mật khẩu cũ sau lúc thư viện xoá phiên cũng phải mất.
      if (changed && newSession && ctx.body?.revokeOtherSessions) {
        const { userId, token } = newSession.session;
        await db.deleteFrom("session").where("userId", "=", userId).where("token", "!=", token).execute();
      }
      const cookie = createAuthCookie("known_device", { maxAge: DEVICE_DAYS * 24 * 60 * 60 });
      const device = ctx.getCookie(cookie.name);
      const counter = counterOf(secret, account, device);
      const known = counter !== account.ref;
      // Chỉ xoá bộ đếm vừa dùng: chủ vào từ máy quen không cho người lạ thêm lượt đoán.
      if (ctx.path === "/sign-in/email") await db.deleteFrom("sign_in_attempts").where("account_ref", "=", counter).execute();
      const value = known && device ? device : signDevice(secret, account, randomBytes(16).toString("hex"));
      ctx.setCookie(cookie.name, value, cookie.attributes);
    }),
  };
}
