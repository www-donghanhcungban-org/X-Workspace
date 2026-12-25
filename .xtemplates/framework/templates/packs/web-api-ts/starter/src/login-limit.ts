// Giới hạn đăng nhập theo tài khoản, đếm trong PostgreSQL nên đúng khi chạy nhiều tiến trình (BE-AUTH-003, SEC-WEB-012).
// - Đếm TRƯỚC khi so mật khẩu, bằng một câu lệnh duy nhất: gửi song song không lách được giới hạn.
// - Email không có thật cũng được đếm và bị khoá như email có thật: phản hồi không cho biết tài khoản nào tồn tại.
// - Lần thử thứ `maxAttempts` đặt hạn khoá; lần bị từ chối sau đó không kéo dài hạn, nên khoá luôn tự hết.
// - Đăng nhập đúng xoá bộ đếm.
// - Thiết bị đã từng đăng nhập đúng có bộ đếm riêng (OWASP “device cookies”): người lạ làm khoá tài khoản thì chủ tài
//   khoản vẫn vào được từ máy quen.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "kysely";
import type { Db, Tx } from "./db.ts";

export interface LoginPolicy {
  maxAttempts: number;
  lockSeconds: number;
}

export const DEFAULT_LOGIN_POLICY: LoginPolicy = { maxAttempts: 10, lockSeconds: 900 };
// Số hàng hết hạn dọn trong mỗi lần thử: nhiều hơn số hàng một lần thử thêm vào, nên bảng không phình mãi.
const SWEEP = 20;

function bounded(env: NodeJS.ProcessEnv, key: string, fallback: number, min: number, max: number): number {
  const raw = env[key];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!/^\d+$/.test(raw) || n < min || n > max) {
    throw new Error(`${key} phải là số nguyên trong ${min}…${max}`);
  }
  return n;
}

// Trần khoá một giờ để không cấu hình nhầm thành khoá vĩnh viễn. Hai giá trị được kiểm cùng nhau: chúng quyết định số lần
// đoán mỗi ngày trên một bộ đếm, mặc định 960. NIST SP 800-63B-4 đòi thêm trần 100 lần sai LIÊN TIẾP không theo thời gian;
// gói cố ý không làm vì trần đó cho người lạ khoá hẳn tài khoản của người khác (ADR-0186).
export const MAX_GUESSES_PER_DAY = 1000;

export function loginPolicyFromEnv(env: NodeJS.ProcessEnv = process.env): LoginPolicy {
  const maxAttempts = bounded(env, "LOGIN_MAX_ATTEMPTS", DEFAULT_LOGIN_POLICY.maxAttempts, 3, 40);
  const lockSeconds = bounded(env, "LOGIN_LOCK_SECONDS", DEFAULT_LOGIN_POLICY.lockSeconds, 260, 3600);
  const perDay = Math.floor((maxAttempts * 86_400) / lockSeconds);
  if (perDay > MAX_GUESSES_PER_DAY) {
    throw new Error(
      `LOGIN_MAX_ATTEMPTS và LOGIN_LOCK_SECONDS cho phép ${perDay} lần đoán mỗi ngày, tối đa ${MAX_GUESSES_PER_DAY}: giảm số lần hoặc tăng thời gian khoá`,
    );
  }
  return { maxAttempts, lockSeconds };
}

// Mã tham chiếu ổn định của một email, dùng làm khoá đếm và ghi log. Có khoá HMAC nên không dò được bằng cách băm một
// danh sách email. Đọc khoá mỗi lần thay vì nhớ trong tiến trình: sau khi xoay khoá, mọi tiến trình dùng ngay khoá mới.
export async function accountRef(db: Db, email: string): Promise<string> {
  const key = await refKey(db);
  return createHmac("sha256", key).update(email).digest("hex");
}

async function refKey(db: Db): Promise<Buffer> {
  return (await db.selectFrom("login_ref_key").select("key").executeTakeFirstOrThrow()).key;
}

const DEVICE_RE = /^([\w-]{22})\.([\w-]{43})$/;

// Chuỗi băm mở đầu bằng NUL, ký tự mà server không nhận trong email: không ai gửi một "email" để nhật ký in ra chữ ký.
// Có chuỗi băm mật khẩu hiện tại trong đó: mật khẩu đổi thì mọi mã đã phát mất hiệu lực, nên người từng biết mật khẩu cũ
// không gom sẵn mã để có thêm lượt đoán.
interface Account {
  ref: string;
  passwordHash: string;
}

function deviceMac(key: Buffer, use: "sign" | "count", { ref, passwordHash }: Account, id: string): Buffer {
  return createHmac("sha256", key).update(`\0${use}\0${ref}\0${id}\0${passwordHash}`).digest();
}

// Mã thiết bị phát sau lần đăng nhập đúng. Nó gắn với một tài khoản, không thay cho mật khẩu và không mở được phiên: người
// lấy được mã chỉ có thêm một bộ đếm. Xoay `login_ref_key` thì mã của mọi tài khoản mất hiệu lực.
export async function issueDevice(db: Db, account: Account): Promise<string> {
  const id = randomBytes(16).toString("base64url");
  return `${id}.${deviceMac(await refKey(db), "sign", account, id).toString("base64url")}`;
}

// Khoá đếm riêng của thiết bị; mã sai, cũ, hoặc của tài khoản khác, thì null và lần thử tính như của người lạ.
export async function deviceCounter(db: Db, account: Account, token: string): Promise<string | null> {
  const [, id, sent] = DEVICE_RE.exec(token) ?? [];
  if (!id || !sent) return null;
  const key = await refKey(db);
  if (!timingSafeEqual(deviceMac(key, "sign", account, id), Buffer.from(sent, "base64url"))) return null;
  return deviceMac(key, "count", account, id).toString("hex");
}

// Mỗi câu lệnh chạy riêng ở READ COMMITTED, kể cả khi database đặt mức cao hơn: nhiều lần thử cùng lúc xếp hàng ở khoá
// hàng thay vì nhận lỗi 40001. Dọn và đếm không chung transaction để hai lần thử không chờ chéo nhau.
export function alone<T>(db: Db, run: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction().setIsolationLevel("read committed").execute(run);
}

export interface Attempt {
  allowed: boolean;
  startsLock: boolean;
  waitSeconds: number;
}

export async function countAttempt(db: Db, ref: string, policy: LoginPolicy): Promise<Attempt> {
  await alone(db, (tx) =>
    sql`
    DELETE FROM login_attempts WHERE account_ref IN (
      SELECT account_ref FROM login_attempts WHERE expires_at <= now() LIMIT ${SWEEP} FOR UPDATE SKIP LOCKED
    )`.execute(tx),
  );
  const { maxAttempts: max, lockSeconds } = policy;
  const res = await alone(db, (tx) =>
    sql<{ attempts: number; wait: number }>`
    INSERT INTO login_attempts AS a (account_ref, attempts, expires_at)
    VALUES (${ref}, 1, now() + make_interval(secs => ${lockSeconds}))
    ON CONFLICT (account_ref) DO UPDATE SET
      attempts = CASE WHEN a.expires_at <= now() THEN 1 ELSE least(a.attempts, ${max}) + 1 END,
      expires_at = CASE
        WHEN a.expires_at <= now() OR a.attempts + 1 = ${max} THEN now() + make_interval(secs => ${lockSeconds})
        ELSE a.expires_at
      END
    RETURNING attempts, ceil(extract(epoch FROM expires_at - now()))::int AS wait`.execute(tx),
  );
  const row = res.rows[0];
  if (!row) throw new Error("không ghi được lần đăng nhập");
  return {
    allowed: row.attempts <= max,
    startsLock: row.attempts === max,
    waitSeconds: Math.max(1, row.wait),
  };
}

export async function clearAttempts(db: Db, ref: string): Promise<void> {
  await db.deleteFrom("login_attempts").where("account_ref", "=", ref).execute();
}
