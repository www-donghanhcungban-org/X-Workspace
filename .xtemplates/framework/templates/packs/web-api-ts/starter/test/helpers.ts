// Mỗi file test: một cơ sở dữ liệu mới trên Postgres thật, dành riêng cho test. Tài khoản quản trị phải là superuser
// (roles.test.ts đọc pg_authid, cấp vai trò pg_*), lấy từ MIGRATION_DATABASE_URL; chưa đặt biến đó thì lấy DATABASE_URL, như src/migrate.ts. Khi có cả hai, DATABASE_URL là tài
// khoản của ứng dụng, có thể chưa được tạo, nên test không dùng tới. Thiếu cả hai → ném lỗi: test đỏ, không bỏ qua.
// `owner` là tài khoản migration, chỉ dùng để dựng dữ liệu mẫu và soi lược đồ. `db` là tài khoản ứng dụng như khi chạy
// thật; server và worker trong test luôn dùng `db`.
import { randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Kysely } from "kysely";
import pg from "pg";
import { createUser } from "../src/auth.ts";
import { createDb, type Db } from "../src/db.ts";
import { migrate } from "../src/migrate.ts";
import { ensureAppLogin } from "../src/roles.ts";
import { type AppOptions, createApp } from "../src/server.ts";

export function adminUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = env.MIGRATION_DATABASE_URL || env.DATABASE_URL;
  if (!url) {
    throw new Error("cần MIGRATION_DATABASE_URL hoặc DATABASE_URL tới Postgres thật cho test tích hợp");
  }
  return url;
}

export function dbUrl(name: string): string {
  const u = new URL(adminUrl());
  u.pathname = `/${name}`;
  return u.toString();
}

export async function admin(statement: string): Promise<void> {
  const client = new pg.Client({ connectionString: adminUrl() });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

export interface Fresh {
  name: string;
  owner: Db;
  db: Db;
  url: string; // chuỗi kết nối của tài khoản ứng dụng
}

// Tài khoản ứng dụng riêng cho từng database: vai trò là của cả cụm mà các file test chạy song song.
export async function openAs(name: string, owner: Db): Promise<Fresh> {
  const url = new URL(dbUrl(name));
  url.username = `${name}_app`;
  url.password = randomBytes(16).toString("hex");
  await ensureAppLogin(owner, url.toString());
  return { name, owner, db: createDb(url.toString()), url: url.toString() };
}

export async function freshDatabase(): Promise<Fresh> {
  const name = `t_${randomBytes(6).toString("hex")}`;
  await admin(`CREATE DATABASE ${name}`);
  const owner = createDb(dbUrl(name));
  await migrate(owner as unknown as Kysely<unknown>, "up");
  return openAs(name, owner);
}

export async function dropDatabase({ name, owner, db }: Fresh): Promise<void> {
  await Promise.all([db.destroy(), owner.destroy()]);
  // pg-pool có thể hoàn tất end() trước khi PostgreSQL nhận Terminate của mọi kết nối rảnh.
  // DROP thường đợi các phiên đó đóng và báo 55006 nếu còn người dùng cơ sở dữ liệu.
  await admin(`DROP DATABASE IF EXISTS ${name}`);
  await admin(`DROP ROLE IF EXISTS ${name}_app`);
}

export interface Tenant {
  id: string;
  userId: string;
  email: string;
  password: string;
}

export async function seedTenant(owner: Db, label: string): Promise<Tenant> {
  const id = randomUUID();
  await owner.insertInto("tenants").values({ id, name: label }).execute();
  const email = `${label}-${id.slice(0, 8)}@example.test`;
  const password = randomBytes(12).toString("base64url");
  const userId = await createUser(owner, id, email, password);
  return { id, userId, email, password };
}

export async function serve(
  db: Db,
  opts: AppOptions = {},
): Promise<{ base: string; close: () => Promise<void> }> {
  const server = createApp(db, opts);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}

export async function call(
  base: string,
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const init: RequestInit = { method, headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch(base + path, init);
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

// `n` lần đăng nhập gửi cùng lúc (mỗi lần chạy scrypt ~0,3 s) — vượt giới hạn đồng thời thì có phản hồi 503.
export async function loginBurst(
  base: string,
  t: Tenant,
  n: number,
): Promise<{ status: number; json: Record<string, unknown>; headers: Headers }[]> {
  const one = async () => {
    const res = await fetch(`${base}/v1/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: t.email, password: t.password }),
    });
    return { status: res.status, json: (await res.json()) as Record<string, unknown>, headers: res.headers };
  };
  return Promise.all(Array.from({ length: n }, one));
}

export async function loginAs(base: string, t: Tenant): Promise<string> {
  const r = await call(base, "POST", "/v1/login", { email: t.email, password: t.password });
  if (r.status !== 200 || typeof r.json.token !== "string") {
    throw new Error(`đăng nhập hỏng: ${r.status}`);
  }
  return r.json.token;
}
