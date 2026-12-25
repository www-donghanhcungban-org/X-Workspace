// Lát dọc: migrate → đăng nhập → tạo dữ liệu → chặn tenant khác (API + RLS) → migration lùi/tiến.

import { connect } from "node:net";
import type { Kysely } from "kysely";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createUser, login, purgeExpiredSessions } from "../src/auth.ts";
import type { Db } from "../src/db.ts";
import { withTenant } from "../src/db.ts";
import { DEFAULT_LOGIN_POLICY } from "../src/login-limit.ts";
import { MIGRATIONS, migrate } from "../src/migrate.ts";
import { DEFAULT_LOGIN_CONCURRENCY, loginConcurrencyFromEnv, Slots } from "../src/server.ts";
import {
  call,
  dropDatabase,
  type Fresh,
  freshDatabase,
  loginAs,
  loginBurst,
  seedTenant,
  serve,
  type Tenant,
} from "./helpers.ts";

let fresh: Fresh;
let db: Db;
let owner: Db;
let base: string;
let close: () => Promise<void>;
let a: Tenant;
let b: Tenant;

beforeAll(async () => {
  ({ db, owner } = fresh = await freshDatabase());
  ({ base, close } = await serve(db));
  a = await seedTenant(owner, "a");
  b = await seedTenant(owner, "b");
});

afterAll(async () => {
  await close();
  await dropDatabase(fresh);
});

describe("đăng nhập", () => {
  it("sai mật khẩu → 401, không lộ email có tồn tại", async () => {
    const wrong = await call(base, "POST", "/v1/login", { email: a.email, password: "sai" });
    const ghost = await call(base, "POST", "/v1/login", { email: "khong-co@example.test", password: "sai" });
    expect(wrong).toEqual({ status: 401, json: { error: "invalid_credentials" } });
    expect(ghost).toEqual(wrong);
  });

  it("mật khẩu chỉ được băm: NUL và U+FFFD đăng nhập được; email có NUL thì không (AUD-CODE-094)", async () => {
    for (const [label, password] of [
      ["nul", "a\u0000b"],
      ["fffd", "ab\ufffdcd"],
    ] as const) {
      const email = `${label}-${a.id.slice(0, 8)}@example.test`;
      await createUser(owner, a.id, email, password);
      expect((await call(base, "POST", "/v1/login", { email, password })).status).toBe(200);
      expect((await call(base, "POST", "/v1/login", { email, password: "sai" })).status).toBe(401);
    }
    const badEmail = await call(base, "POST", "/v1/login", { email: "a\u0000@example.test", password: "x" });
    expect(badEmail).toEqual({ status: 422, json: { error: "invalid_email" } });
  });

  it("nửa cặp thay thế trong mật khẩu bị từ chối ở cả tạo tài khoản lẫn đăng nhập, không trùng hash với U+FFFD (D-898)", async () => {
    const email = `replacement-${a.id.slice(0, 8)}@example.test`;
    await createUser(owner, a.id, email, "ab\ufffdcd");
    for (const lone of ["ab\ud800cd", "ab\udfffcd"]) {
      await expect(createUser(owner, a.id, `lone-${a.id.slice(0, 8)}@example.test`, lone)).rejects.toThrow(
        RangeError,
      );
      const refused = await call(base, "POST", "/v1/login", { email, password: lone });
      expect(refused).toEqual({ status: 422, json: { error: "invalid_password" } });
      expect((await login(db, email, lone, DEFAULT_LOGIN_POLICY)).outcome).toBe("failure"); // gọi thẳng, không qua kiểm đầu vào của server
    }
    expect((await login(db, email, "ab\ufffdcd", DEFAULT_LOGIN_POLICY)).outcome).toBe("success");
  });

  it("draftScope: cùng tài khoản thì giống nhau ở mọi phiên, khác tài khoản hay khác tenant thì khác", async () => {
    const login = async (who: Tenant) => {
      const r = await call(base, "POST", "/v1/login", { email: who.email, password: who.password });
      expect(r.status).toBe(200);
      return r.json as { token: string; draftScope: string };
    };
    const first = await login(a);
    const again = await login(a);
    expect(first.draftScope).toMatch(/^[0-9a-f]{64}$/);
    expect(again.draftScope).toBe(first.draftScope);
    expect(again.token).not.toBe(first.token);
    const email = `mate-${a.id.slice(0, 8)}@example.test`;
    const mate = { ...a, email, userId: await createUser(owner, a.id, email, a.password) };
    const scopes = [first.draftScope, (await login(mate)).draftScope, (await login(b)).draftScope];
    expect(new Set(scopes).size).toBe(3);
    // Nhãn đối chiếu nháp không phải thông tin xác thực và không để lộ định danh.
    for (const part of [first.token, a.id, a.userId, a.email]) {
      expect(first.draftScope).not.toContain(part);
    }
    expect((await call(base, "GET", "/v1/notes", undefined, first.draftScope)).status).toBe(401);
  });

  it("không token / token giả → 401", async () => {
    expect((await call(base, "GET", "/v1/notes")).status).toBe(401);
    expect((await call(base, "GET", "/v1/notes", undefined, "gia")).status).toBe(401);
  });

  it("đăng nhập đồng thời vượt giới hạn → 503 busy kèm retry-after; chỗ được trả lại sau 200 và 401", async () => {
    const small = await serve(db, { loginConcurrency: 1 });
    try {
      const burst = await loginBurst(small.base, a, 4);
      const statuses = burst.map((r) => r.status).sort();
      expect(statuses[0]).toBe(200);
      expect(statuses.at(-1)).toBe(503);
      for (const r of burst.filter((x) => x.status === 503)) {
        expect(r.json).toEqual({ error: "busy" });
        expect(r.headers.get("retry-after")).toBe("1");
      }
      const wrong = await call(small.base, "POST", "/v1/login", { email: a.email, password: "sai" });
      expect(wrong.status).toBe(401);
      expect(typeof (await loginAs(small.base, a))).toBe("string"); // 401 không giữ chỗ
      expect((await loginBurst(small.base, a, 1))[0]?.status).toBe(200); // 200 không giữ chỗ
    } finally {
      await small.close();
    }
  });

  it("đầu vào sai bị từ chối trước khi giữ chỗ scrypt", async () => {
    const small = await serve(db, { loginConcurrency: 1 });
    try {
      const bad = await Promise.all(
        Array.from({ length: 4 }, () => call(small.base, "POST", "/v1/login", { email: "", password: "x" })),
      );
      expect(bad.map((r) => r.status)).toEqual([422, 422, 422, 422]);
    } finally {
      await small.close();
    }
  });

  it("Slots và LOGIN_CONCURRENCY: đầy thì từ chối, trả chỗ thì nhận lại, cấu hình sai thì ném", () => {
    const s = new Slots(2);
    expect([s.tryAcquire(), s.tryAcquire(), s.tryAcquire()]).toEqual([true, true, false]);
    s.release();
    expect(s.tryAcquire()).toBe(true);
    s.release();
    s.release();
    expect(s.used).toBe(0);
    expect(() => s.release()).toThrow();
    for (const bad of [0, -1, 1.5, Number.NaN]) {
      expect(() => new Slots(bad)).toThrow();
    }
    expect(loginConcurrencyFromEnv({})).toBe(DEFAULT_LOGIN_CONCURRENCY);
    expect(loginConcurrencyFromEnv({ LOGIN_CONCURRENCY: "" })).toBe(DEFAULT_LOGIN_CONCURRENCY);
    expect(loginConcurrencyFromEnv({ LOGIN_CONCURRENCY: "8" })).toBe(8);
    for (const bad of ["0", "-1", "1.5", "abc", " 2"]) {
      expect(() => loginConcurrencyFromEnv({ LOGIN_CONCURRENCY: bad })).toThrow(/LOGIN_CONCURRENCY/);
    }
  });

  it("mọi phản hồi mang x-content-type-options: nosniff (200, 401, 404)", async () => {
    for (const [path, status] of [
      ["/healthz", 200],
      ["/v1/notes", 401],
      ["/khong-co", 404],
    ] as const) {
      const res = await fetch(base + path);
      expect(res.status).toBe(status);
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      await res.arrayBuffer();
    }
  });

  it("phiên hết hạn được dọn: của chính user khi đăng nhập, của mọi user bằng purgeExpiredSessions", async () => {
    const past = new Date(Date.now() - 3600_000);
    const expired = (t: Tenant, h: string) => ({
      token_hash: h,
      user_id: t.userId,
      tenant_id: t.id,
      expires_at: past,
    });
    await db
      .insertInto("sessions")
      .values([expired(a, "het-han-a"), expired(b, "het-han-b")])
      .execute();
    const hashes = async () =>
      (await db.selectFrom("sessions").select("token_hash").where("expires_at", "<=", past).execute()).map(
        (r) => r.token_hash,
      );
    const ta = await loginAs(base, a);
    expect(await hashes()).toEqual(["het-han-b"]); // đăng nhập của A chỉ dọn phiên của A
    expect(await purgeExpiredSessions(db)).toBeGreaterThanOrEqual(1);
    expect(await hashes()).toEqual([]);
    expect((await call(base, "GET", "/v1/notes", undefined, ta)).status).toBe(200); // phiên còn hạn không bị xoá
  });
});

describe("cô lập tenant", () => {
  it("tenant B không đọc được ghi chú của A qua API", async () => {
    const ta = await loginAs(base, a);
    const tb = await loginAs(base, b);
    const created = await call(base, "POST", "/v1/notes", { body: "bí mật của A" }, ta);
    expect(created.status).toBe(201);
    const id = String(created.json.id);
    expect((await call(base, "GET", `/v1/notes/${id}`, undefined, ta)).status).toBe(200);
    expect(await call(base, "GET", `/v1/notes/${id}`, undefined, tb)).toEqual({
      status: 404,
      json: { error: "not_found" },
    });
    const listB = await call(base, "GET", "/v1/notes", undefined, tb);
    expect(listB.json.notes).toEqual([]);
  });

  it("RLS chặn ở tầng cơ sở dữ liệu, kể cả khi truy vấn quên lọc tenant", async () => {
    await withTenant(db, a.id, (tx) =>
      tx.insertInto("notes").values({ body: "x", created_by: a.userId }).execute(),
    );
    const seenByB = await withTenant(db, b.id, (tx) => tx.selectFrom("notes").select("tenant_id").execute());
    expect(seenByB.every((r) => r.tenant_id === b.id)).toBe(true);
    const ofA = await sql<{
      n: number;
    }>`SELECT count(*)::int AS n FROM notes WHERE tenant_id = ${a.id}`.execute(owner);
    expect(ofA.rows[0]?.n).toBeGreaterThan(0); // kết nối quản trị (bỏ qua RLS) thấy dòng của A — B thì không
    expect(seenByB).toEqual([]);
  });

  it("ghi dữ liệu mang tenant khác bị từ chối (WITH CHECK)", async () => {
    await expect(
      withTenant(db, b.id, (tx) =>
        tx
          .insertInto("notes")
          .values({ body: "giả mạo", created_by: b.userId, tenant_id: a.id } as never)
          .execute(),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("thiếu ngữ cảnh tenant → lỗi, không trả dữ liệu", async () => {
    await expect(
      db.transaction().execute(async (tx) => {
        await sql`SET LOCAL ROLE app_rw`.execute(tx);
        return tx.selectFrom("notes").selectAll().execute();
      }),
    ).rejects.toThrow(/app.tenant_id/);
  });
});

it("danh sách xếp ổn định khi nhiều ghi chú trùng thời điểm tạo", async () => {
  const t = await seedTenant(owner, "order");
  // Cùng transaction thì `now()` như nhau: thứ tự phải do khoá phụ `id` quyết định, không do kế hoạch truy vấn.
  const ids = await withTenant(db, t.id, async (tx) => {
    const rows = await tx
      .insertInto("notes")
      .values(Array.from({ length: 6 }, (_, i) => ({ body: `n${i}`, created_by: t.userId })))
      .returning(["id", "created_at"])
      .execute();
    expect(new Set(rows.map((r) => r.created_at.getTime())).size).toBe(1);
    return rows.map((r) => r.id);
  });
  const list = await call(base, "GET", "/v1/notes", undefined, await loginAs(base, t));
  const listed = (list.json.notes as { id: string }[]).map((n) => n.id);
  expect(listed).toEqual([...ids].sort().reverse());
});

describe("migration", () => {
  it("lùi hết rồi tiến lại: không còn bảng ứng dụng sau khi lùi, schema dựng lại đủ", async () => {
    const scratch = await freshDatabase();
    try {
      const raw = scratch.owner as unknown as Kysely<unknown>;
      await migrate(raw, "reset");
      const left = await sql<{ n: number }>`
        SELECT count(*)::int AS n FROM pg_tables
        WHERE schemaname IN ('public', 'app') AND tablename NOT LIKE 'kysely_%'`.execute(raw);
      expect(left.rows[0]?.n).toBe(0);
      const steps = await migrate(raw, "up");
      expect(steps).toEqual(Object.keys(MIGRATIONS).map((m) => `Up ${m} Success`));
      expect(await migrate(raw, "up")).toEqual([]); // lần hai: no-op, không lỗi (DB-MIG-004)
      const rls = await sql<{ relname: string }>`
        SELECT relname FROM pg_class WHERE relrowsecurity AND relforcerowsecurity ORDER BY relname`.execute(
        raw,
      );
      expect(rls.rows.map((r) => r.relname)).toEqual(["job_effects", "jobs", "note_requests", "notes"]);
    } finally {
      await dropDatabase(scratch);
    }
  });

  it("từng migration lùi một bước rồi tiến lại đều chạy", async () => {
    const scratch = await freshDatabase();
    try {
      const raw = scratch.owner as unknown as Kysely<unknown>;
      for (let i = 0; i < Object.keys(MIGRATIONS).length; i += 1) {
        await migrate(raw, "down");
      }
      expect(await migrate(raw, "up")).toHaveLength(Object.keys(MIGRATIONS).length);
    } finally {
      await dropDatabase(scratch);
    }
  });

  it("nâng từ 0006 đang có dữ liệu: tài khoản, phiên và ghi chú cũ dùng tiếp được", async () => {
    const scratch = await freshDatabase();
    const raw = scratch.owner as unknown as Kysely<unknown>;
    const served = await serve(scratch.db);
    try {
      const t = await seedTenant(scratch.owner, "old");
      const token = await loginAs(served.base, t);
      const note = await call(served.base, "POST", "/v1/notes", { body: "cũ" }, token);
      const later = Object.keys(MIGRATIONS).filter((m) => m > "0006_note_requests");
      for (let i = 0; i < later.length; i += 1) await migrate(raw, "down");
      expect(await migrate(raw, "up")).toEqual(later.map((m) => `Up ${m} Success`));
      const list = await call(served.base, "GET", "/v1/notes", undefined, token);
      expect([list.status, list.json.notes]).toEqual([200, [note.json]]);
      expect(typeof (await loginAs(served.base, t))).toBe("string");
    } finally {
      await served.close();
      await dropDatabase(scratch);
    }
  });

  // Đường lùi ghi ở README dựa vào đúng hành vi này: bản dev chạy `migrate up` trước khi mở server, nên ảnh cũ hơn
  // cơ sở dữ liệu không khởi động được cho tới khi migration mới được lùi bằng mã mới. Đổi hành vi thì sửa cả README.
  it("ảnh cũ hơn cơ sở dữ liệu bị từ chối cho tới khi migration mới được lùi bằng mã mới", async () => {
    const scratch = await freshDatabase();
    try {
      const raw = scratch.owner as unknown as Kysely<unknown>;
      const newest = Object.keys(MIGRATIONS).at(-1);
      const older = Object.fromEntries(Object.entries(MIGRATIONS).slice(0, -1));
      const oldImage = new Migrator({ db: raw, provider: { getMigrations: async () => older } });
      const refused = await oldImage.migrateToLatest();
      expect(String(refused.error)).toContain(`previously executed migration ${newest} is missing`);
      expect(await migrate(raw, "down")).toEqual([`Down ${newest} Success`]);
      const accepted = await oldImage.migrateToLatest();
      expect([accepted.error, accepted.results]).toEqual([undefined, []]);
    } finally {
      await dropDatabase(scratch);
    }
  });
});

describe("đầu vào thô", () => {
  it("request-target URL không parse được → 400, server vẫn sống", async () => {
    const { hostname, port } = new URL(base);
    const reply = await new Promise<string>((ok, bad) => {
      const sock = connect(Number(port), hostname, () =>
        sock.end("GET http://[::1 HTTP/1.1\r\nHost: x\r\n\r\n"),
      );
      let data = "";
      sock.on("data", (c) => {
        data += String(c);
      });
      sock.on("end", () => ok(data));
      sock.on("error", bad);
    });
    expect(reply.split("\r\n")[0]).toBe("HTTP/1.1 400 Bad Request");
    expect(reply).toContain('"invalid_url"');
    expect(reply.toLowerCase()).toContain("x-content-type-options: nosniff");
    expect((await call(base, "GET", "/healthz")).status).toBe(200);
  });
});
