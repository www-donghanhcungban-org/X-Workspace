// Mật khẩu: scrypt (node:crypto) với muối ngẫu nhiên; phiên: token ngẫu nhiên 32 byte, DB chỉ lưu sha256 của token.
import { createHash, randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { sql } from "kysely";
import type { Db } from "./db.ts";
import {
  accountRef,
  alone,
  clearAttempts,
  countAttempt,
  deviceCounter,
  issueDevice,
  type LoginPolicy,
} from "./login-limit.ts";

type Cost = { N: number; r: number; p: number; maxmem: number };
const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: Cost) => Promise<Buffer>;
const KEY_LEN = 32;
// Tham số ghi trong chuỗi hash (`scrypt$N=…,r=…,p=…$muối$khoá`): tăng cost sau này không phá hash cũ.
// Mặc định N=2^17, r=8, p=1 (OWASP Password Storage Cheat Sheet).
const COST = { N: 2 ** 17, r: 8, p: 1 };
const MAXMEM = 256 * 1024 * 1024;
export const SESSION_HOURS = 12;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEY_LEN, { ...COST, maxmem: MAXMEM });
  const params = `N=${COST.N},r=${COST.r},p=${COST.p}`;
  return `scrypt$${params}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

function parseCost(params: string): Cost | null {
  const m = /^N=(\d+),r=(\d+),p=(\d+)$/.exec(params);
  if (!m) return null;
  const [N, r, p] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return N >= 2 ** 14 && N <= 2 ** 20 && r >= 1 && r <= 32 && p >= 1 && p <= 16
    ? { N, r, p, maxmem: MAXMEM }
    : null;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, params, salt, key] = stored.split("$");
  const cost = parseCost(params ?? "");
  if (scheme !== "scrypt" || !cost || !salt || !key) {
    return false;
  }
  const want = Buffer.from(key, "base64url");
  const got = await scrypt(password, Buffer.from(salt, "base64url"), want.length, cost);
  return got.length === want.length && timingSafeEqual(got, want);
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface Principal {
  userId: string;
  tenantId: string;
}

// Mật khẩu giả để so khi email không tồn tại — thời gian trả lời không lộ email nào có thật.
const DUMMY = `scrypt$N=${COST.N},r=${COST.r},p=${COST.p}$${randomBytes(16).toString("base64url")}$${randomBytes(KEY_LEN).toString("base64url")}`;

// `knownDevice`: lần thử mang mã thiết bị đúng nên được đếm riêng.
export type LoginResult = { accountRef: string; knownDevice: boolean } & (
  | { outcome: "success"; userId: string; token: string; draftScope: string; deviceToken: string }
  | { outcome: "failure"; lockSeconds: number } // > 0: chính lần thử này làm bộ đếm bị khoá
  | { outcome: "locked"; retryAfterS: number }
);

export async function login(
  db: Db,
  email: string,
  password: string,
  policy: LoginPolicy,
  device = "",
): Promise<LoginResult> {
  const address = email.trim().toLowerCase();
  const ref = await accountRef(db, address);
  // Đọc trước khi đếm vì mã thiết bị gắn với mật khẩu hiện tại. Email không có thật đi đúng các bước này với DUMMY.
  const user = await db
    .selectFrom("users")
    .select(["id", "tenant_id", "password_hash"])
    .where("email", "=", address)
    .executeTakeFirst();
  const account = { ref, passwordHash: user?.password_hash ?? DUMMY };
  const own = await deviceCounter(db, account, device);
  const counter = own ?? ref;
  const who = { accountRef: ref, knownDevice: own !== null };
  const attempt = await countAttempt(db, counter, policy);
  if (!attempt.allowed) {
    return { ...who, outcome: "locked", retryAfterS: attempt.waitSeconds };
  }
  // Chuỗi có nửa cặp thay thế không băm được đúng chuỗi đã gửi (Node đổi thành U+FFFD): không bao giờ khớp (D-898).
  const ok = (await verifyPassword(password, account.passwordHash)) && password.isWellFormed();
  const failure = {
    ...who,
    outcome: "failure",
    lockSeconds: attempt.startsLock ? policy.lockSeconds : 0,
  } as const;
  if (!user || !ok) {
    return failure;
  }
  const deviceToken = own ? device : await issueDevice(db, account);
  // Dọn phiên hết hạn của chính user này (AUD-SEC-532) TRƯỚC khi ghi phiên mới — dọn lỗi thì chưa có phiên mồ côi;
  // bảng không phình theo số lần đăng nhập; user không đăng nhập lại thì dọn bằng `purgeExpiredSessions` theo lịch.
  await db
    .deleteFrom("sessions")
    .where("user_id", "=", user.id)
    .where("expires_at", "<=", sql<Date>`now()`)
    .execute();
  const token = randomBytes(32).toString("base64url");
  // So mật khẩu mất vài trăm mili giây. Mật khẩu đổi trong lúc đó thì câu INSERT không chọn được hàng nào: trả lời như sai
  // mật khẩu và giữ nguyên bộ đếm, không mở phiên bằng mật khẩu cũ. Chạy ở READ COMMITTED vì mức cao hơn có thể đọc hàng
  // `users` từ trước khi mật khẩu đổi.
  const opened = await alone(db, async (tx) => {
    const res = await tx
      .insertInto("sessions")
      .columns(["token_hash", "user_id", "tenant_id", "expires_at"])
      .expression((eb) =>
        eb
          .selectFrom("users")
          .select([
            sql<string>`${tokenHash(token)}::text`.as("token_hash"),
            "id",
            "tenant_id",
            // Một nguồn giờ (DB) cho cấp hạn, kiểm hạn và dọn: lệch giờ app/DB không làm phiên hết hạn sớm/muộn.
            sql<Date>`now() + make_interval(hours => ${SESSION_HOURS})`.as("expires_at"),
          ])
          .where("id", "=", user.id)
          .where("password_hash", "=", user.password_hash),
      )
      .executeTakeFirst();
    if (!res.numInsertedOrUpdatedRows) return false;
    // Chỉ xoá bộ đếm vừa dùng: chủ tài khoản vào từ máy quen không cho người lạ thêm lượt đoán.
    await clearAttempts(tx, counter);
    return true;
  });
  if (!opened) {
    return failure;
  }
  const draftScope = createHash("sha256").update(`${user.tenant_id}:${user.id}`).digest("hex");
  return { ...who, outcome: "success", userId: user.id, token, draftScope, deviceToken };
}

// Huỷ đúng phiên của token này; phiên khác của cùng tài khoản giữ nguyên (BE-AUTH-004). Trả id người dùng, hoặc null khi
// phiên không còn (đã đăng xuất, đã dọn).
export async function logout(db: Db, token: string): Promise<string | null> {
  const row = await db
    .deleteFrom("sessions")
    .where("token_hash", "=", tokenHash(token))
    .returning("user_id")
    .executeTakeFirst();
  return row?.user_id ?? null;
}

// Dọn mọi phiên hết hạn (chạy định kỳ, vd cron/worker); trả số phiên đã xoá. Hạn so bằng đồng hồ của DB.
export async function purgeExpiredSessions(db: Db): Promise<number> {
  const res = await db.deleteFrom("sessions").where("expires_at", "<=", sql<Date>`now()`).executeTakeFirst();
  return Number(res.numDeletedRows);
}

export async function authenticate(db: Db, token: string): Promise<Principal | null> {
  const row = await db
    .selectFrom("sessions")
    .select(["user_id", "tenant_id"])
    .where("token_hash", "=", tokenHash(token))
    .where("expires_at", ">", sql<Date>`now()`)
    .executeTakeFirst();
  return row ? { userId: row.user_id, tenantId: row.tenant_id } : null;
}

export async function createUser(db: Db, tenantId: string, email: string, password: string): Promise<string> {
  // Nửa cặp thay thế bị đổi thành U+FFFD trước khi băm: nhiều mật khẩu khác nhau cho cùng một hash (D-898).
  if (!password.isWellFormed()) {
    throw new RangeError("password must be well-formed UTF-16 (no lone surrogates)");
  }
  const id = randomUUID();
  await db
    .insertInto("users")
    .values({
      id,
      tenant_id: tenantId,
      email: email.trim().toLowerCase(),
      password_hash: await hashPassword(password),
    })
    .execute();
  return id;
}
