// Đăng xuất phía máy chủ, giới hạn đăng nhập theo tài khoản và nhật ký đăng nhập. Mỗi server trong file là một "tiến
// trình": nối bằng pool riêng tới cùng database.
import { createHash } from "node:crypto";
import { type IncomingMessage, request } from "node:http";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clientAddress, clientName } from "../src/audit.ts";
import { hashPassword } from "../src/auth.ts";
import { createDb, type Db } from "../src/db.ts";
import {
  accountRef,
  countAttempt,
  DEFAULT_IP_POLICY,
  DEFAULT_LOGIN_POLICY,
  ipBucket,
  ipPolicyFromEnv,
  type LoginPolicy,
  loginPolicyFromEnv,
  sourceRef,
} from "../src/login-limit.ts";
import {
  call,
  dropDatabase,
  type Fresh,
  freshDatabase,
  loginAs,
  seedTenant,
  serve,
  type Tenant,
} from "./helpers.ts";

// Đếm số lần chạy scrypt và tham số của nó: đo việc làm thay vì đo giây. `gate.hold` chạy xong thì lần scrypt kế tiếp
// mới bắt đầu, nên test chen được đúng vào giữa lúc đọc chuỗi băm và lúc mở phiên.
const { kdf, gate } = vi.hoisted(() => ({
  kdf: vi.fn(),
  gate: { hold: undefined as (() => Promise<void>) | undefined },
}));
vi.mock("node:crypto", async (load) => {
  const real = await load<typeof import("node:crypto")>();
  const scrypt = (...args: Parameters<typeof real.scrypt>) => {
    kdf(args[2], args[3]);
    const { hold } = gate;
    gate.hold = undefined;
    if (hold) void hold().finally(() => real.scrypt(...args));
    else real.scrypt(...args);
  };
  return { ...real, scrypt };
});

type Line = Record<string, unknown>;
const POLICY: LoginPolicy = { maxAttempts: 3, lockSeconds: 600 };

let fresh: Fresh;
let db: Db;
let owner: Db;
let base: string;
let close: () => Promise<void>;
const raw: string[] = [];
const lines = (): Line[] => raw.map((l) => JSON.parse(l) as Line);

beforeAll(async () => {
  ({ db, owner } = fresh = await freshDatabase());
  ({ base, close } = await serve(db, { loginPolicy: POLICY, audit: (l) => raw.push(l) }));
});

// Mọi test gọi từ 127.0.0.1: xoá bộ đếm để giới hạn theo địa chỉ không cộng dồn giữa các test.
beforeEach(async () => {
  await owner.deleteFrom("login_attempts").execute();
});

afterAll(async () => {
  await close();
  await dropDatabase(fresh);
});

async function attempt(at: string, email: string, password = "sai", deviceToken?: unknown) {
  const res = await fetch(`${at}/v1/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, deviceToken }),
  });
  return { status: res.status, body: await res.text(), wait: res.headers.get("retry-after") };
}

const read = async (token: string) => (await call(base, "GET", "/v1/notes", undefined, token)).status;
const leave = (token?: string) => call(base, "POST", "/v1/logout", undefined, token);

// Đưa hạn khoá về quá khứ thay vì chờ.
async function expire(email: string): Promise<void> {
  await owner
    .updateTable("login_attempts")
    .set({ expires_at: new Date(Date.now() - 1000) })
    .where("account_ref", "=", await accountRef(db, email))
    .execute();
}

describe("đăng xuất", () => {
  it("huỷ phiên ở máy chủ: token cũ nhận 401 ngay, gọi lại vẫn 200", async () => {
    const t = await seedTenant(owner, "out");
    const token = await loginAs(base, t);
    expect(await read(token)).toBe(200);
    for (let i = 0; i < 2; i += 1) {
      expect(await leave(token)).toEqual({ status: 200, json: { status: "signed_out" } });
      expect(await read(token)).toBe(401);
    }
    expect(await leave()).toEqual({ status: 401, json: { error: "unauthorized" } });
    expect((await leave("chua-tung-co")).status).toBe(200);
  });

  it("chỉ huỷ phiên của người gọi: phiên khác của cùng tài khoản và của người khác còn nguyên", async () => {
    const t = await seedTenant(owner, "two");
    const other = await seedTenant(owner, "far");
    const [phone, laptop, stranger] = [
      await loginAs(base, t),
      await loginAs(base, t),
      await loginAs(base, other),
    ];
    await leave(phone);
    expect([await read(phone), await read(laptop), await read(stranger)]).toEqual([401, 200, 200]);
  });
});

describe("đổi mật khẩu trong lúc có người đang đăng nhập", () => {
  const sessionsOf = (t: Tenant) =>
    owner.selectFrom("sessions").select("token_hash").where("user_id", "=", t.userId).execute();

  it("mật khẩu đổi sau khi đã đọc chuỗi băm cũ thì không mở phiên, trả lời như sai mật khẩu", async () => {
    const t = await seedTenant(owner, "midway");
    const wrong = await attempt(base, (await seedTenant(owner, "midway-other")).email);
    const next = "mat-khau-moi-cua-chu";
    raw.length = 0;
    gate.hold = async () => {
      const password_hash = await hashPassword(next);
      await owner.updateTable("users").set({ password_hash }).where("id", "=", t.userId).execute();
    };
    expect(await attempt(base, t.email, t.password)).toEqual(wrong);
    expect(await sessionsOf(t)).toEqual([]);
    expect(lines().map((e) => [e.event, e.outcome, e.reason])).toEqual([
      ["auth.login", "denied", "invalid_credentials"],
    ]);
    // Lần đó vẫn tính vào giới hạn: còn đúng hai lần nữa trước khi khoá.
    expect((await attempt(base, t.email)).status).toBe(401);
    expect((await attempt(base, t.email)).status).toBe(401);
    expect((await attempt(base, t.email, next)).status).toBe(429);
    await expire(t.email);
    expect((await attempt(base, t.email, next)).status).toBe(200);
    expect(await sessionsOf(t)).toHaveLength(1);
  });

  // Các bước ở mục “Đổi mật khẩu” trong README của gói. Không có LOCK thì phiên có thể mở sau DELETE mà trước COMMIT.
  it("giao dịch đổi mật khẩu theo README không để sót phiên mở bằng mật khẩu cũ", async () => {
    const t = await seedTenant(owner, "locked");
    await loginAs(base, t);
    const password_hash = await hashPassword("mat-khau-moi-cua-chu");
    const late = await owner.transaction().execute(async (tx) => {
      await sql`LOCK TABLE sessions IN SHARE ROW EXCLUSIVE MODE`.execute(tx);
      await tx.updateTable("users").set({ password_hash }).where("id", "=", t.userId).execute();
      await tx.deleteFrom("sessions").where("user_id", "=", t.userId).execute();
      const pending = attempt(base, t.email, t.password);
      await vi.waitFor(
        async () => {
          const waiting = await sql`
            SELECT FROM pg_locks WHERE relation = 'public.sessions'::regclass AND NOT granted`.execute(owner);
          expect(waiting.rows).toHaveLength(1);
        },
        { timeout: 20_000, interval: 20 },
      );
      return { pending };
    });
    expect((await late.pending).status).toBe(401);
    expect(await sessionsOf(t)).toEqual([]);
  });
});

describe("giới hạn đăng nhập", () => {
  it("quá số lần thì 429 kèm retry-after, đúng mật khẩu cũng bị từ chối, có hiệu lực ở mọi tiến trình", async () => {
    const t = await seedTenant(owner, "lock");
    const pool = createDb(fresh.url, 2);
    const twin = await serve(pool, { loginPolicy: POLICY, audit: () => {} });
    try {
      const seen = [];
      for (const at of [base, twin.base, base]) seen.push((await attempt(at, t.email)).status);
      expect(seen).toEqual([401, 401, 401]);
      for (const at of [base, twin.base]) {
        const refused = await attempt(at, t.email, t.password);
        expect([refused.status, refused.body]).toEqual([429, '{"error":"too_many_attempts"}']);
        expect(Number(refused.wait)).toBeGreaterThan(0);
        expect(Number(refused.wait)).toBeLessThanOrEqual(POLICY.lockSeconds);
      }
    } finally {
      await twin.close();
      await pool.destroy();
    }
  });

  it("email không có tài khoản nhận đúng chuỗi phản hồi như email có thật", async () => {
    const t = await seedTenant(owner, "ghost");
    const run = async (email: string) => {
      const out = [];
      for (let i = 0; i < 5; i++) {
        const r = await attempt(base, email);
        out.push([r.status, r.body, r.wait === null]);
      }
      return out;
    };
    const real = await run(t.email);
    expect(real.map(([status]) => status)).toEqual([401, 401, 401, 429, 429]);
    expect(await run("khong-co-that@example.test")).toEqual(real);
    // Viết hoa hay thêm khoảng trắng vẫn là cùng một tài khoản.
    expect((await attempt(base, ` ${t.email.toUpperCase()} `)).status).toBe(429);
  });

  it("email không có tài khoản tốn đúng lượng băm mật khẩu như email có thật", async () => {
    const t = await seedTenant(owner, "work");
    const work = async (email: string) => {
      kdf.mockClear();
      expect((await attempt(base, email)).status).toBe(401);
      return kdf.mock.calls;
    };
    const real = await work(t.email);
    expect(real).toHaveLength(1);
    expect(await work("khong-ton-cong@example.test")).toEqual(real);
  });

  const enter = async (t: Tenant, device?: unknown) => {
    const r = await attempt(base, t.email, t.password, device);
    const { deviceToken } = JSON.parse(r.body) as { deviceToken?: string };
    return { status: r.status, device: deviceToken ?? "" };
  };

  it("người lạ giữ khoá tài khoản thì thiết bị đã từng đăng nhập vẫn vào được", async () => {
    const t = await seedTenant(owner, "device");
    const { device } = await enter(t);
    expect(device).toMatch(/^[\w-]{22}\.[\w-]{43}$/);
    for (let i = 0; i < 4; i++) await attempt(base, t.email);
    expect((await enter(t)).status).toBe(429);
    raw.length = 0;
    // Mỗi lần vào đúng nhận lại chính mã đó, và không mở khoá cho người lạ.
    for (let i = 0; i < 2; i += 1) expect(await enter(t, device)).toEqual({ status: 200, device });
    expect(lines().map((e) => [e.outcome, e.known_device])).toEqual([
      ["success", true],
      ["success", true],
    ]);
    expect(raw.join()).not.toContain(device.split(".")[0]);
    expect((await attempt(base, t.email)).status).toBe(429);
  });

  it("thiết bị quen cũng có giới hạn riêng, dò từ đó không ảnh hưởng máy khác", async () => {
    const t = await seedTenant(owner, "stolen");
    const { device } = await enter(t);
    const seen = [];
    for (let i = 0; i < 4; i++) seen.push((await attempt(base, t.email, "sai", device)).status);
    expect(seen).toEqual([401, 401, 401, 429]);
    expect((await enter(t, device)).status).toBe(429);
    expect((await enter(t)).status).toBe(200);
  });

  it("mã thiết bị giả, của tài khoản khác hoặc sai kiểu không cho thêm lượt đoán", async () => {
    const t = await seedTenant(owner, "forge");
    const mate = await seedTenant(owner, "forge-mate");
    const mine = (await enter(mate)).device;
    const [id, mac] = (await enter(t)).device.split(".") as [string, string];
    const other = "A".repeat(22);
    const fakes = [mine, `${other}.${mac}`, `${id}.${"A".repeat(43)}`, `${id}.${mac}x`, id, "", 7, null, {}];
    const seen = [];
    for (const fake of fakes) seen.push((await attempt(base, t.email, "sai", fake)).status);
    expect(seen).toEqual([401, 401, 401, 429, 429, 429, 429, 429, 429]);
    // Người đọc nhật ký không lấy được chữ ký bằng cách gửi chuỗi được ký làm email: server từ chối NUL.
    expect((await attempt(base, `\0sign\0${"a".repeat(64)}\0${id}`)).status).toBe(422);
  });

  it("đổi mật khẩu thì mọi mã thiết bị đã phát hết hiệu lực, người từng biết mật khẩu không gom được lượt đoán", async () => {
    const t = await seedTenant(owner, "rotate");
    const hoard = [];
    for (let i = 0; i < 4; i++) hoard.push((await enter(t)).device);
    expect(new Set(hoard).size).toBe(4);
    const next = { ...t, password: "mat-khau-moi-cua-chu" };
    await owner
      .updateTable("users")
      .set({ password_hash: await hashPassword(next.password) })
      .where("id", "=", t.userId)
      .execute();
    raw.length = 0;
    const seen = [];
    for (const device of [...hoard, ...hoard])
      seen.push((await attempt(base, t.email, t.password, device)).status);
    expect(seen).toEqual([401, 401, 401, 429, 429, 429, 429, 429]);
    expect(lines().some((e) => e.known_device)).toBe(false);
    // Chủ tài khoản vào bằng mật khẩu mới thì máy của họ nhận mã mới, dùng được ngay.
    await expire(t.email);
    const { status, device } = await enter(next, hoard[0]);
    expect([status, hoard.includes(device)]).toEqual([200, false]);
    raw.length = 0;
    expect(await enter(next, device)).toEqual({ status: 200, device });
    expect(lines()[0]?.known_device).toBe(true);
    // Email không có tài khoản: mã đúng dạng cũng chỉ được đếm như người lạ.
    const ghost = [];
    for (const old of hoard) ghost.push((await attempt(base, "ma-cu@example.test", "sai", old)).status);
    expect(ghost).toEqual([401, 401, 401, 429]);
  });

  it("khoá có hạn: bị từ chối thêm không kéo dài khoá, hết hạn thì vào được", async () => {
    const t = await seedTenant(owner, "expiry");
    for (let i = 0; i < 3; i++) await attempt(base, t.email);
    const until = async () =>
      (
        await owner
          .selectFrom("login_attempts")
          .select("expires_at")
          .where("account_ref", "=", await accountRef(db, t.email))
          .executeTakeFirstOrThrow()
      ).expires_at.getTime();
    const before = await until();
    for (let i = 0; i < 4; i++) expect((await attempt(base, t.email)).status).toBe(429);
    expect(await until()).toBe(before);
    await expire(t.email);
    expect((await attempt(base, t.email, t.password)).status).toBe(200);
  });

  it("đăng nhập đúng xoá bộ đếm; tài khoản khác không bị ảnh hưởng", async () => {
    const t = await seedTenant(owner, "reset");
    for (let round = 0; round < 2; round++) {
      expect((await attempt(base, t.email)).status).toBe(401);
      expect((await attempt(base, t.email)).status).toBe(401);
      expect((await attempt(base, t.email, t.password)).status).toBe(200);
    }
    const near = await seedTenant(owner, "near");
    for (let i = 0; i < 4; i++) await attempt(base, t.email);
    expect((await attempt(base, near.email, near.password)).status).toBe(200);
  });

  // Đếm sau khi so mật khẩu, hoặc đọc rồi mới ghi, thì cả loạt gửi song song cùng lọt.
  it("gửi song song không lách được giới hạn, kể cả khi database đặt mức SERIALIZABLE", async () => {
    const url = new URL(fresh.url);
    url.searchParams.set("options", "-c default_transaction_isolation=serializable");
    for (const [i, at] of [fresh.url, url.toString()].entries()) {
      const pool = createDb(at, 10);
      try {
        const ref = createHash("sha256").update(`race-${i}`).digest("hex");
        const all = await Promise.all(Array.from({ length: 40 }, () => countAttempt(pool, ref, POLICY)));
        expect(all.filter((r) => r.allowed)).toHaveLength(POLICY.maxAttempts);
        expect(all.filter((r) => r.startsLock)).toHaveLength(1);
      } finally {
        await pool.destroy();
      }
    }
  });

  it("hàng hết hạn được dọn trong lúc đếm, hàng còn hạn thì giữ", async () => {
    const row = (i: number, ms: number) => ({
      account_ref: i.toString(16).padStart(64, "0"),
      attempts: 1,
      expires_at: new Date(Date.now() + ms),
    });
    await owner
      .insertInto("login_attempts")
      .values([row(1, -5000), row(2, -5000), row(3, 60_000)])
      .execute();
    await attempt(base, "don-dep@example.test");
    const left = await owner
      .selectFrom("login_attempts")
      .select("account_ref")
      .where("account_ref", "like", "000000%")
      .execute();
    expect(left.map((r) => r.account_ref)).toEqual([row(3, 0).account_ref]);
  });

  it("cấu hình có trần: không đặt được khoá vĩnh viễn hay bỏ giới hạn", () => {
    expect(loginPolicyFromEnv({})).toEqual(DEFAULT_LOGIN_POLICY);
    expect(loginPolicyFromEnv({ LOGIN_MAX_ATTEMPTS: "", LOGIN_LOCK_SECONDS: "3600" })).toEqual({
      ...DEFAULT_LOGIN_POLICY,
      lockSeconds: 3600,
    });
    for (const bad of ["0", "2", "41", "-1", "1.5", "abc", " 5"]) {
      expect(() => loginPolicyFromEnv({ LOGIN_MAX_ATTEMPTS: bad })).toThrow(/LOGIN_MAX_ATTEMPTS/);
    }
    for (const bad of ["0", "1", "259", "3601", "Infinity"]) {
      expect(() => loginPolicyFromEnv({ LOGIN_LOCK_SECONDS: bad })).toThrow(/LOGIN_LOCK_SECONDS/);
    }
    // Từng số hợp lệ nhưng ghép lại thì gần như không còn giới hạn.
    const pair = (max: number, lock: number) =>
      loginPolicyFromEnv({ LOGIN_MAX_ATTEMPTS: String(max), LOGIN_LOCK_SECONDS: String(lock) });
    expect(() => pair(40, 260)).toThrow(/13292 lần đoán mỗi ngày/);
    expect(() => pair(10, 860)).toThrow(/lần đoán mỗi ngày/);
    expect(pair(40, 3600)).toEqual({ maxAttempts: 40, lockSeconds: 3600 });
    expect(pair(3, 260)).toEqual({ maxAttempts: 3, lockSeconds: 260 });
  });
});

describe("giới hạn đăng nhập theo địa chỉ", () => {
  async function from(at: string, forwarded: string | null, email: string, password = "sai") {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (forwarded !== null) headers["x-forwarded-for"] = forwarded;
    const body = JSON.stringify({ email, password });
    const res = await fetch(`${at}/v1/login`, { method: "POST", headers, body });
    return { status: res.status, body: await res.text(), wait: res.headers.get("retry-after") };
  }

  async function withServer(
    loginIp: { maxAttempts: number; trustProxy: boolean },
    run: (at: string) => Promise<void>,
  ): Promise<void> {
    const server = await serve(db, { loginPolicy: POLICY, loginIp, audit: (l) => raw.push(l) });
    try {
      await run(server.base);
    } finally {
      await server.close();
    }
  }

  const attemptsOf = async (ref: string) =>
    (
      await owner.selectFrom("login_attempts").select("attempts").where("account_ref", "=", ref).execute()
    ).map((r) => r.attempts);

  it("mặc định: nguồn thử lần thứ 101 nhận 429, không chạy scrypt, không đụng bộ đếm tài khoản", async () => {
    const t = await seedTenant(owner, "spray");
    expect((await from(base, null, "a@example.test")).status).toBe(401);
    // Đưa bộ đếm tới sát trần thay vì chạy scrypt 99 lần.
    await owner
      .updateTable("login_attempts")
      .set({ attempts: DEFAULT_IP_POLICY.maxAttempts - 1 })
      .where("account_ref", "=", await sourceRef(db, "127.0.0.1"))
      .execute();
    expect((await from(base, null, "b@example.test")).status).toBe(401);
    kdf.mockClear();
    raw.length = 0;
    const refused = await from(base, null, t.email, t.password);
    expect([refused.status, refused.body]).toEqual([429, '{"error":"too_many_attempts"}']);
    expect(Number(refused.wait)).toBeGreaterThan(0);
    expect(Number(refused.wait)).toBeLessThanOrEqual(POLICY.lockSeconds);
    expect(kdf).not.toHaveBeenCalled();
    expect(await attemptsOf(await accountRef(db, t.email))).toEqual([]);
    expect(lines().map((e) => [e.event, e.reason])).toEqual([["auth.login", "ip_locked"]]);
    expect(raw.join()).not.toContain(t.email);
  });

  it("không tin proxy: đổi X-Forwarded-For không lách được", async () => {
    await withServer({ maxAttempts: 2, trustProxy: false }, async (at) => {
      const seen = [];
      for (let i = 1; i <= 3; i++) seen.push((await from(at, `203.0.113.${i}`, `u${i}@example.test`)).status);
      expect(seen).toEqual([401, 401, 429]);
    });
  });

  it("sau proxy tin cậy: đếm theo địa chỉ cuối, địa chỉ khác vẫn vào được, nhật ký ghi địa chỉ khách", async () => {
    const t = await seedTenant(owner, "proxy");
    await withServer({ maxAttempts: 2, trustProxy: true }, async (at) => {
      raw.length = 0;
      const seen = [];
      // Phần đầu do khách tự đặt: đổi mỗi lần cũng không thoát khỏi địa chỉ proxy ghi ở cuối.
      for (let i = 1; i <= 3; i++) {
        seen.push((await from(at, `198.51.100.${i}, 203.0.113.9`, `p${i}@example.test`)).status);
      }
      expect(seen).toEqual([401, 401, 429]);
      expect(lines().map((e) => [e.event, e.reason ?? null, e.source_ip])).toEqual([
        ["auth.login", "invalid_credentials", "203.0.113.9"],
        ["auth.lockout", "ip_locked", "203.0.113.9"],
        ["auth.login", "invalid_credentials", "203.0.113.9"],
        ["auth.login", "ip_locked", "203.0.113.9"],
      ]);
      expect((await from(at, "203.0.113.10", t.email, t.password)).status).toBe(200);
      // Header hỏng hoặc rỗng: đếm theo địa chỉ kết nối.
      raw.length = 0;
      expect((await from(at, "khong-phai-ip", "h1@example.test")).status).toBe(401);
      expect((await from(at, " ", "h2@example.test")).status).toBe(401);
      expect((await from(at, "fe80::1%<x>", "h3@example.test")).status).toBe(429);
      for (const e of lines()) expect(e.source_ip).toMatch(/127\.0\.0\.1$/);
    });
  });

  it("đăng nhập đúng không xoá bộ đếm địa chỉ", async () => {
    const t = await seedTenant(owner, "keep");
    await withServer({ maxAttempts: 2, trustProxy: false }, async (at) => {
      expect((await from(at, null, t.email, t.password)).status).toBe(200);
      expect((await from(at, null, t.email, t.password)).status).toBe(200);
      expect((await from(at, null, t.email, t.password)).status).toBe(429);
    });
  });

  it("lần bị trả 503 busy không tính vào trần của địa chỉ, địa chỉ đã khoá không giành chỗ", async () => {
    const t = await seedTenant(owner, "busy");
    const loginIp = { maxAttempts: 2, trustProxy: false };
    const server = await serve(db, { loginConcurrency: 1, loginPolicy: POLICY, loginIp, audit: () => {} });
    const enter = () => from(server.base, null, t.email, t.password);
    let release = () => {};
    const held = new Promise<void>((ok) => {
      release = ok;
    });
    try {
      let entered = () => {};
      const inside = new Promise<void>((ok) => {
        entered = ok;
      });
      gate.hold = () => {
        entered();
        return held;
      };
      const first = enter();
      await inside;
      for (let i = 0; i < 3; i++) expect((await enter()).status).toBe(503);
      const source = await sourceRef(db, "127.0.0.1");
      expect(await attemptsOf(source)).toEqual([1]);
      // Địa chỉ đã bị khoá nhận 429 ngay cả khi hết chỗ: nó không được giành chỗ đăng nhập của địa chỉ khác.
      const attempts = (n: number) =>
        owner.updateTable("login_attempts").set({ attempts: n }).where("account_ref", "=", source).execute();
      await attempts(loginIp.maxAttempts + 1);
      const refused = await enter();
      expect([refused.status, Number(refused.wait) > 0]).toEqual([429, true]);
      await attempts(1);
      release();
      expect((await first).status).toBe(200);
      const seen = [];
      for (let i = 0; i < 3; i++) seen.push((await enter()).status);
      expect(seen).toEqual([200, 429, 429]);
    } finally {
      release();
      gate.hold = undefined;
      await server.close();
    }
  });

  it("nhiều lần thử cùng lúc từ một địa chỉ: chỉ đúng số lần của trần được so mật khẩu", async () => {
    const loginIp = { maxAttempts: 2, trustProxy: false };
    const server = await serve(db, { loginConcurrency: 6, loginPolicy: POLICY, loginIp, audit: () => {} });
    try {
      // Hai lượt: lần bị từ chối ở bước đếm phải trả lại chỗ, và khoá hết hạn thì địa chỉ thử lại được.
      for (let round = 0; round < 2; round++) {
        const burst = Array.from({ length: 6 }, (_, i) => from(server.base, null, `burst${i}@example.test`));
        const seen = (await Promise.all(burst)).map((r) => r.status).sort();
        expect(seen).toEqual([401, 401, 429, 429, 429, 429]);
        const past = new Date(Date.now() - 1000);
        await owner.updateTable("login_attempts").set({ expires_at: past }).execute();
      }
    } finally {
      await server.close();
    }
  });

  it("proxy ghi địa chỉ kèm cổng: đọc đúng địa chỉ, dạng hỏng thì lấy địa chỉ kết nối", () => {
    const read = (forwarded: string) =>
      clientAddress(
        {
          headers: { "x-forwarded-for": forwarded },
          socket: { remoteAddress: "10.0.0.1" },
        } as unknown as IncomingMessage,
        true,
      );
    for (const [sent, got] of [
      ["1.2.3.4:5678", "1.2.3.4"],
      ["9.9.9.9, 1.2.3.4:80", "1.2.3.4"],
      ["[::1]:443", "::1"],
      ["[2001:db8::7]", "2001:db8::7"],
      ["2001:db8::1", "2001:db8::1"],
    ] as const) {
      expect([sent, read(sent)]).toEqual([sent, got]);
    }
    for (const bad of [
      "1.2.3.4:",
      "1.2.3.4:abc",
      "1.2.3.4:123456",
      "host.test:80",
      "[::1]:",
      "[::1",
      "[]:80",
      "[1.2.3.4]:80",
      "[fe80::1%eth0]:443",
    ]) {
      expect([bad, read(bad)]).toEqual([bad, "10.0.0.1"]);
    }
  });

  it("IPv6 gom theo /64, IPv4 ánh xạ trong IPv6 tính như IPv4", () => {
    expect(ipBucket("203.0.113.9")).toBe("203.0.113.9");
    expect(ipBucket("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(ipBucket("::ffff:203.0.113.10")).not.toBe(ipBucket("::ffff:203.0.113.9"));
    expect(ipBucket("2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2::/64");
    expect(ipBucket("2001:DB8:1:2::")).toBe("2001:db8:1:2::/64");
    expect(ipBucket("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ipBucket("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
    expect(ipBucket("::1")).toBe("0:0:0:0::/64");
    expect(ipBucket("")).toBe("");
  });

  it("cấu hình: chỉ tin proxy khi AUTH_TRUST_PROXY=1, giá trị lạ thì không khởi động, số lần có trần", () => {
    expect(ipPolicyFromEnv({})).toEqual({ maxAttempts: 100, trustProxy: false });
    for (const off of ["", "0"]) {
      expect(ipPolicyFromEnv({ LOGIN_IP_MAX_ATTEMPTS: "", AUTH_TRUST_PROXY: off })).toEqual(
        DEFAULT_IP_POLICY,
      );
    }
    for (const bad of ["true", "yes", "2", "01", " 1", "1 "]) {
      expect(() => ipPolicyFromEnv({ AUTH_TRUST_PROXY: bad })).toThrow(/AUTH_TRUST_PROXY/);
    }
    expect(ipPolicyFromEnv({ LOGIN_IP_MAX_ATTEMPTS: "500", AUTH_TRUST_PROXY: "1" })).toEqual({
      maxAttempts: 500,
      trustProxy: true,
    });
    for (const bad of ["0", "9", "10001", "-1", "1.5", "abc"]) {
      expect(() => ipPolicyFromEnv({ LOGIN_IP_MAX_ATTEMPTS: bad })).toThrow(/LOGIN_IP_MAX_ATTEMPTS/);
    }
  });
});

describe("nhật ký đăng nhập", () => {
  async function story(t: Tenant): Promise<{ token: string; events: Line[] }> {
    raw.length = 0;
    const token = await loginAs(base, t);
    for (let i = 0; i < 4; i++) await attempt(base, t.email);
    await leave(token);
    await leave(token);
    return { token, events: lines() };
  }

  it("ghi thành công, thất bại, khoá và đăng xuất; không có email, mật khẩu hay token", async () => {
    const t = await seedTenant(owner, "audit");
    const { token, events } = await story(t);
    expect(events.map((e) => [e.event, e.outcome, e.reason ?? null])).toEqual([
      ["auth.login", "success", null],
      ["auth.login", "denied", "invalid_credentials"],
      ["auth.login", "denied", "invalid_credentials"],
      ["auth.login", "denied", "invalid_credentials"],
      ["auth.lockout", "denied", null],
      ["auth.login", "denied", "locked"],
      ["auth.logout", "success", null], // lần gọi lại không huỷ phiên nào nên không ghi
    ]);
    expect(events.map((e) => e.actor ?? null)).toEqual([t.userId, null, null, null, null, null, t.userId]);
    expect(new Set(events.slice(0, 6).map((e) => e.account_ref)).size).toBe(1);
    for (const e of events) {
      expect(e.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
      expect(e.source_ip).toMatch(/127\.0\.0\.1$/);
    }
    expect(new Set(events.map((e) => e.request_id)).size).toBe(6); // hai dòng của lần thử gây khoá chung một request
    const tokenHash = createHash("sha256").update(token).digest("hex");
    for (const secret of [t.email, t.email.split("@")[0] ?? "", t.password, token, tokenHash, "sai"]) {
      expect(raw.join("\n")).not.toContain(secret);
    }
  });

  it("mã tham chiếu cần khoá: băm email không ra, khoá khác cho mã khác", async () => {
    const email = "doan-duoc@example.test";
    const before = await accountRef(db, email);
    expect(before).toMatch(/^[0-9a-f]{64}$/);
    expect(await accountRef(db, email)).toBe(before);
    expect(before).not.toBe(createHash("sha256").update(email).digest("hex"));
    const { key } = await owner.selectFrom("login_ref_key").select("key").executeTakeFirstOrThrow();
    await owner
      .updateTable("login_ref_key")
      .set({ key: Buffer.alloc(32, 7) })
      .execute();
    try {
      expect(await accountRef(db, email)).not.toBe(before);
    } finally {
      await owner.updateTable("login_ref_key").set({ key }).execute();
    }
  });

  it("người gửi không chèn được dòng log hay dữ liệu lạ qua email và user-agent", async () => {
    raw.length = 0;
    const forged = 'x\r\n{"event":"auth.login","outcome":"success"}\u2028@example.test';
    await attempt(base, forged);
    const { hostname, port } = new URL(base);
    await new Promise<void>((ok, bad) => {
      const body = JSON.stringify({ email: "ua@example.test", password: "x" });
      const headers = { "user-agent": 'Mozilla/5.0 lo@example.test","event":"gia Chrome/140.0.0.0' };
      const req = request({ hostname, port, path: "/v1/login", method: "POST", headers }, (res) => {
        res.resume().on("end", ok);
      });
      req.on("error", bad).end(body);
    });
    expect(raw).toHaveLength(2);
    for (const line of raw) expect(line).toMatch(/^[\x20-\x7e]+$/);
    expect(lines().map((e) => e.outcome)).toEqual(["denied", "denied"]);
    expect(lines()[1]?.user_agent).toBe("Mozilla/5.0 Chrome/140.0.0.0");
    expect([clientName(undefined), clientName("a@b.test"), clientName(`${"A".repeat(21)}/1`)]).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("mặc định ghi ra stdout, mỗi sự kiện một dòng", async () => {
    const t = await seedTenant(owner, "stdout");
    const plain = await serve(db);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await loginAs(plain.base, t);
      expect(log.mock.calls.map(([l]) => (JSON.parse(String(l)) as Line).event)).toEqual(["auth.login"]);
    } finally {
      log.mockRestore();
      await plain.close();
    }
  });
});
