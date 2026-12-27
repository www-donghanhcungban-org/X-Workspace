import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getMigrations } from "better-auth/db/migration";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { choice, date, defineResource, text } from "../src/resources/define.ts";
import { resources } from "../src/resources/index.ts";
import { createAuth } from "../src/server/auth.ts";
import { assertSafeAccount } from "../src/server/db.ts";
import { createTable } from "../src/server/ddl.ts";
import { MIGRATIONS, migrate } from "../src/server/migrate.ts";
import { listRecords, saveRecord } from "../src/server/records.ts";
import { newActor, openDb, type TestDb } from "./helpers.ts";

let t: TestDb;
beforeAll(async () => {
  t = await openDb();
});
afterAll(() => t.close());

/** Cột và ràng buộc của một bảng, dạng so được. */
async function shape(table: string): Promise<unknown> {
  const columns = await sql`SELECT column_name, data_type, is_nullable FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ${table} ORDER BY column_name`.execute(t.admin);
  const checks = await sql<{ rule: string }>`SELECT pg_get_constraintdef(oid) AS rule FROM pg_constraint
    WHERE conrelid = ${table}::regclass AND contype = 'c' ORDER BY 1`.execute(t.admin);
  return { columns: columns.rows, checks: checks.rows.map((row) => row.rule) };
}

describe("bảng khớp khai báo", () => {
  it.each(resources.map((resource) => [resource.name, resource] as const))("%s", async (name, resource) => {
    const twin = defineResource({ ...resource, name: `${name}_twin` });
    await t.runner.exec(createTable(twin));
    expect(await shape(name), `khai báo ${name} đã đổi mà chưa có migration`).toEqual(await shape(twin.name));
  });

  it("bảng nghiệp vụ nào cũng bật và ép RLS", async () => {
    const { rows } = await sql<{ relname: string }>`SELECT c.relname FROM pg_class c
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'org_id' AND NOT a.attisdropped
      WHERE c.relkind = 'r' AND c.relname <> 'members' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)`.execute(t.admin);
    expect(rows).toEqual([]);
  });

  it("Better Auth không đòi thêm bảng hay cột", async () => {
    const plan = await getMigrations(createAuth(t.admin).options);
    expect([plan.toBeCreated, plan.toBeAdded]).toEqual([[], []]);
  });
});

describe("tài nguyên mới", () => {
  it("từ khai báo tới đọc ghi được, ngày không lệch múi giờ", async () => {
    const visits = defineResource({
      name: "visits",
      label: "Lịch hẹn",
      singular: "lịch hẹn",
      fields: {
        place: text("Nơi hẹn"),
        day: date("Ngày"),
        kind: choice("Loại", { first: "Lần đầu", again: "Tái khám" }, { optional: true }),
      },
      search: ["place"],
      access: { read: ["owner"], write: ["owner"], remove: ["owner"] },
    });
    await t.runner.exec(createTable(visits));
    const owner = await newActor(t.admin);
    expect(await saveRecord(t.admin, owner, visits, { place: "Q1", day: "2027-01-01", kind: "" })).toEqual({ status: "ok" });
    const { records } = await listRecords(t.admin, owner, visits);
    expect(records[0]?.values).toEqual({ place: "Q1", day: "2027-01-01", kind: null });
  });

  it("tên trùng từ khoá SQL vẫn dùng được", async () => {
    const order = defineResource({
      name: "order",
      label: "Đơn",
      singular: "đơn",
      fields: { from: text("Từ"), end: date("Hạn", { optional: true }), limit: choice("Mức", { low: "Thấp" }) },
      search: ["from"],
      access: { read: ["owner"], write: ["owner"], remove: ["owner"] },
    });
    await t.runner.exec(createTable(order));
    const owner = await newActor(t.admin);
    expect(await saveRecord(t.admin, owner, order, { from: "Huế", end: "2027-02-03", limit: "low" })).toEqual({ status: "ok" });
    expect((await listRecords(t.admin, owner, order, { search: "huế" })).total).toBe(1);
  });

  it("từ chối tên có thể phá câu SQL và trường tìm kiếm sai", () => {
    const base = {
      label: "A",
      singular: "a",
      fields: { ok: text("Ok") },
      search: [],
      access: { read: [], write: [], remove: [] },
    };
    expect(() => defineResource({ ...base, name: "a; DROP TABLE x" })).toThrow();
    expect(() => defineResource({ ...base, name: "a", fields: { org_id: text("x") } })).toThrow();
    expect(() => defineResource({ ...base, name: "a", fields: { k: choice("x", { "a'b": "x" }) } })).toThrow();
    expect(() => defineResource({ ...base, name: "a", search: ["khac"] })).toThrow();
  });
});

describe("migration", () => {
  it("chạy lại không làm gì; tệp đã áp mà bị sửa thì dừng", async () => {
    expect(await migrate(t.runner)).toEqual([]);
    const folder = await mkdtemp(path.join(os.tmpdir(), "migrations-"));
    try {
      await cp(MIGRATIONS, folder, { recursive: true });
      await writeFile(path.join(folder, "0001_base.sql"), "SELECT 1;");
      await expect(migrate(t.runner, folder)).rejects.toThrow(/đã áp rồi mà bị sửa/);
    } finally {
      await rm(folder, { recursive: true });
    }
  });

  it("tệp sai mẫu tên thì báo lỗi, không bỏ qua", async () => {
    const folder = await mkdtemp(path.join(os.tmpdir(), "migrations-"));
    try {
      await writeFile(path.join(folder, "0920_Orders.sql"), "SELECT 1;");
      await expect(migrate(t.runner, folder)).rejects.toThrow(/0920_Orders/);
    } finally {
      await rm(folder, { recursive: true });
    }
  });

  it("tệp lỗi giữa chừng thì lùi hết và lần sau chạy lại được", async () => {
    const folder = await mkdtemp(path.join(os.tmpdir(), "migrations-"));
    const file = path.join(folder, "0900_half.sql");
    try {
      await writeFile(file, "CREATE TABLE half (id int); SELECT khong_co_ham();");
      await expect(migrate(t.runner, folder)).rejects.toThrow(/0900_half/);
      await writeFile(file, "CREATE TABLE half (id int);");
      expect(await migrate(t.runner, folder)).toEqual(["0900_half.sql"]);
    } finally {
      await rm(folder, { recursive: true });
    }
  });
});

describe("tài khoản của ứng dụng", () => {
  it("từ chối tài khoản quản trị", async () => {
    await expect(assertSafeAccount(t.admin)).rejects.toThrow(/README/);
  });

  it("tài khoản theo README: đăng nhập được, quên withOrg thì bị từ chối quyền", async () => {
    const name = `web_${Date.now()}`;
    await t.runner.exec(
      `CREATE ROLE ${name} LOGIN; GRANT app_auth TO ${name}; GRANT app_rw TO ${name} WITH INHERIT FALSE, SET TRUE;`,
    );
    try {
      await t.admin.connection().execute(async (db) => {
        await sql`SET ROLE ${sql.id(name)}`.execute(db);
        try {
          await assertSafeAccount(db);
          await db.selectFrom("user").selectAll().execute();
          await db.deleteFrom("sign_in_attempts").execute();
          // Đặt sẵn tổ chức vẫn không đủ: thiếu vai trò `app_rw` là không đọc được.
          await sql`SELECT set_config('app.org_id', gen_random_uuid()::text, false)`.execute(db);
          await expect(db.selectFrom("customers").selectAll().execute()).rejects.toThrow(/permission denied/);
        } finally {
          await sql`RESET ROLE`.execute(db);
          await sql`RESET app.org_id`.execute(db);
        }
      });
    } finally {
      await t.runner.exec(`DROP ROLE ${name}`);
    }
  });

  it("vai trò dữ liệu nghiệp vụ không đọc được tài khoản, tổ chức, thành viên", async () => {
    await t.admin.connection().execute(async (db) => {
      await sql`SET ROLE app_rw`.execute(db);
      try {
        for (const table of ["user", "session", "account", "sign_in_attempts", "organizations", "members"]) {
          await expect(db.selectFrom(table).selectAll().execute(), table).rejects.toThrow(/permission denied/);
        }
      } finally {
        await sql`RESET ROLE`.execute(db);
      }
    });
  });

  /** Chạy `assertSafeAccount` bằng một tài khoản mới đã được cấp thêm quyền. */
  async function checkAs(grants: (name: string) => string, undo = ""): Promise<void> {
    const name = `web_${Math.random().toString(36).slice(2, 10)}`;
    await t.runner.exec(`CREATE ROLE ${name} LOGIN; GRANT app_auth TO ${name}; ${grants(name)}`);
    try {
      await t.admin.connection().execute(async (db) => {
        await sql`SET ROLE ${sql.id(name)}`.execute(db);
        try {
          await assertSafeAccount(db);
        } finally {
          await sql`RESET ROLE`.execute(db);
        }
      });
    } finally {
      await t.runner.exec(`${undo} DROP ROLE ${name}`);
    }
  }

  it("từ chối tài khoản mượn được quyền cao hơn qua vai trò khác", async () => {
    const admin = (await sql<{ name: string }>`SELECT current_user AS name`.execute(t.admin)).rows[0]?.name ?? "";
    const hidden = `bypass_${Date.now()}`;
    await t.runner.exec(`CREATE ROLE ${hidden} BYPASSRLS`);
    const cases = [
      (name: string) => `GRANT app_rw TO ${name};`,
      (name: string) => `GRANT "${admin}" TO ${name} WITH INHERIT FALSE;`,
      (name: string) => `GRANT ${hidden} TO ${name} WITH INHERIT FALSE;`,
      (name: string) => `GRANT pg_read_all_data TO ${name};`,
      (name: string) => `ALTER ROLE ${name} CREATEROLE;`,
    ];
    for (const grants of cases) await expect(checkAs(grants), grants("web")).rejects.toThrow(/README/);
    await t.runner.exec(`DROP ROLE ${hidden}`);
  });

  it("bảng có RLS của phần mở rộng ở schema khác không làm ứng dụng từ chối khởi động", async () => {
    await t.runner.exec(`CREATE SCHEMA cron; CREATE TABLE cron.job (id int); ALTER TABLE cron.job ENABLE ROW LEVEL SECURITY;
      CREATE POLICY own ON cron.job USING (true); GRANT SELECT ON cron.job TO PUBLIC;`);
    await checkAs(() => "");
    await checkAs(
      (name) => `GRANT USAGE ON SCHEMA cron TO ${name};`,
      "REVOKE USAGE ON SCHEMA cron FROM PUBLIC; DROP SCHEMA cron CASCADE;",
    );
  });
});
