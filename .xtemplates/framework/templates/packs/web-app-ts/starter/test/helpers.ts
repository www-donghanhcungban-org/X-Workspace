// Mặc định mỗi tệp test một PostgreSQL nhúng trong bộ nhớ. CI đặt TEST_DATABASE_URL để chạy đúng bộ này trên PostgreSQL thật.
import { randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { Kysely, PGliteDialect, PostgresDialect, sql } from "kysely";
import pg from "pg";
import { vi } from "vitest";
import type { Role } from "../src/resources/define.ts";
import type { Db, Tables } from "../src/server/db.ts";
import { createOrganization, findMember } from "../src/server/members.ts";
import { migrate, type SqlRunner } from "../src/server/migrate.ts";
import type { Actor } from "../src/server/records.ts";

export interface TestDb {
  /** Tài khoản quản trị: chỉ để dựng dữ liệu và soi kết quả. */
  admin: Db;
  runner: SqlRunner;
  close(): Promise<void>;
}

export async function openDb(): Promise<TestDb> {
  const url = process.env.TEST_DATABASE_URL;
  const opened = url ? await openServer(url) : await openEmbedded();
  await migrate(opened.runner);
  return opened;
}

async function openEmbedded(): Promise<TestDb> {
  const pglite = await PGlite.create();
  const admin = new Kysely<Tables>({ dialect: new PGliteDialect({ pglite }) });
  return {
    admin,
    runner: {
      exec: async (text) => void (await pglite.exec(text)),
      rows: async (text) => (await pglite.query<Record<string, unknown>>(text)).rows,
    },
    close: () => admin.destroy(),
  };
}

async function openServer(url: string): Promise<TestDb> {
  const name = `test_${randomBytes(6).toString("hex")}`;
  const root = new pg.Client({ connectionString: url });
  await root.connect();
  await root.query(`CREATE DATABASE ${name}`);
  const target = new URL(url);
  target.pathname = `/${name}`;
  const client = new pg.Client({ connectionString: target.href });
  await client.connect();
  const admin = new Kysely<Tables>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: target.href, max: 4 }) }),
  });
  return {
    admin,
    runner: {
      exec: async (text) => void (await client.query(text)),
      rows: async (text) => (await client.query<Record<string, unknown>>(text)).rows,
    },
    close: async () => {
      await admin.destroy();
      await client.end();
      await root.query(`DROP DATABASE ${name}`);
      await root.end();
    },
  };
}

/** Chạy `run` và trả mọi thứ nó in ra, gồm cả chi tiết nằm trong lỗi. */
export async function logged(run: () => Promise<unknown>): Promise<string> {
  const lines: unknown[] = [];
  const spies = (["log", "info", "warn", "error"] as const).map((name) =>
    vi.spyOn(console, name).mockImplementation((...args) => void lines.push(...args)),
  );
  try {
    await run();
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
  return lines.map((line) => (line instanceof Error ? JSON.stringify({ ...line, text: line.message }) : String(line))).join("\n");
}

/**
 * Mọi lần thêm vào `table` đều lỗi, câu thông báo mang giá trị của `column`. Không dựa vào `detail`: PostgreSQL giấu giá trị ở đó
 * khi bảng có RLS. Trả hàm gỡ.
 */
export async function refuseInsert(runner: SqlRunner, table: string, column: string): Promise<() => Promise<void>> {
  await runner.exec(`CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS
    $f$ BEGIN RAISE EXCEPTION 'từ chối %', NEW."${column}"; END $f$;
    CREATE TRIGGER refuse BEFORE INSERT ON "${table}" FOR EACH ROW EXECUTE FUNCTION refuse()`);
  return () => runner.exec(`DROP TRIGGER refuse ON "${table}"; DROP FUNCTION refuse()`);
}

/** Mã trong liên kết của một thư. */
export const tokenIn = (mail: { text: string } | undefined): string => /token=(\w+)/.exec(mail?.text ?? "")?.[1] ?? "không có";

let counter = 0;

/** Một người dùng làm chủ một tổ chức mới; `role` khác thì hạ vai trò sau khi tạo. */
export async function newActor(db: Db, role: Role = "owner"): Promise<Actor> {
  const id = `user-${++counter}`;
  await db
    .insertInto("user")
    .values({ id, name: id, email: `${id}@example.com`, emailVerified: false })
    .execute();
  await createOrganization(db, id, `Tổ chức ${counter}`);
  if (role !== "owner") await db.updateTable("members").set({ role }).where("user_id", "=", id).execute();
  const member = await findMember(db, id);
  if (!member) throw new Error("không tạo được thành viên");
  return { userId: member.userId, orgId: member.orgId, role: member.role };
}

export const count = async (db: Db, table: string): Promise<number> =>
  Number((await sql<{ n: string }>`SELECT count(*) AS n FROM ${sql.table(table)}`.execute(db)).rows[0]?.n);
