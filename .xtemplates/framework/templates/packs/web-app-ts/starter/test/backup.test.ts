// Sao lưu và khôi phục. `pg_dump`/`pg_restore` ở đây là bản giả ghi lại nó được gọi thế nào; lượt đi về bằng công cụ thật trên
// hai cụm PostgreSQL nằm ở CI của khung.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { Socket } from "node:net";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backup, checkRestored, checkRestoreTarget, pgEnv, pgRestore, pinRestoreAddress, restore } from "../src/server/backup.ts";
import { migrate, type SqlRunner } from "../src/server/migrate.ts";

const PASSWORD = "mật khẩu/bí@mật";
const URL_WITH_PASSWORD = `postgres://quan%20tri:${encodeURIComponent(PASSWORD)}@127.0.0.1:1/c%C6%A1_s%E1%BB%9F?sslmode=disable`;

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(path.join(os.tmpdir(), "backup-"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(folder, { recursive: true });
});

const at = (name: string): string => path.join(folder, name);
const read = (name: string): string => readFileSync(at(name), "utf8");

/** Đặt một công cụ giả lên PATH: ghi đối số và biến môi trường, rồi chạy `body`. */
function fakeTool(name: "pg_dump" | "pg_restore", body: string): void {
  writeFileSync(at(name), `#!/bin/sh\nprintf '%s\\n' "$@" > '${at("argv")}'\nenv > '${at("env")}'\n${body}\n`);
  chmodSync(at(name), 0o700);
  vi.stubEnv("PATH", `${folder}:${process.env.PATH}`);
}

describe("kết nối", () => {
  it("chuỗi kết nối đi qua biến môi trường của libpq", () => {
    expect(pgEnv(URL_WITH_PASSWORD)).toMatchObject({
      PGHOST: "127.0.0.1",
      PGPORT: "1",
      PGUSER: "quan tri",
      PGPASSWORD: PASSWORD,
      PGDATABASE: "cơ_sở",
      PGSSLMODE: "disable",
    });
    expect(pgEnv("postgres://u@[::1]/d").PGHOST).toBe("::1");
    expect(pgEnv("postgres://u@/d?host=%2Fvar%2Frun").PGHOST).toBe("/var/run");
  });

  it("chuỗi kết nối sai thì báo lỗi, không in lại chuỗi đó", () => {
    for (const url of [
      `không phải địa chỉ ${PASSWORD}`,
      "postgres://u:bimat@/d",
      "postgres://u:bimat@may",
      "postgres://u:bimat@may/d?la=1",
      // Mật khẩu chưa mã hoá %: `URL` đọc phần trước dấu ?, /, # thành cổng, phần sau thành tham số, tên CSDL hay mảnh.
      "postgres://admin:2026?bimat@may/d",
      "postgres://admin:?bimat@may/d",
      "postgres://admin:12/bimat@may/d",
      "postgres://admin:12#bimat@may/d",
      "postgres://u@may/d?bimat=1",
      "postgres://u@may/db%00",
      "postgres://u:m%00at@may/d",
      "postgres://u@may/d?host=may%00",
    ]) {
      let message = "";
      try {
        pgEnv(url);
      } catch (error) {
        message = JSON.stringify({ ...(error as Error), text: (error as Error).message });
      }
      expect(message, url).toMatch(/MIGRATION_DATABASE_URL/);
      expect(message).not.toMatch(/bimat|mật khẩu/);
    }
  });

  it("bỏ biến của libpq có thể dẫn sang máy chủ khác", () => {
    const names = ["PGSERVICE", "PGSERVICEFILE", "PGHOSTADDR", "PGTARGETSESSIONATTRS", "PGLOADBALANCEHOSTS"];
    for (const name of names) vi.stubEnv(name, "khac");
    const env = pgEnv(URL_WITH_PASSWORD);
    expect(names.map((name) => env[name])).toEqual(names.map(() => undefined));
  });

  const cli = (args: string[], url: string, node: string[] = []) =>
    spawnSync(process.execPath, [...node, "scripts/db-copy.ts", ...args], {
      encoding: "utf8",
      env: { ...process.env, MIGRATION_DATABASE_URL: url },
    });

  it("chỉ nối khi cấu hình kiểm tra và khôi phục cùng đích", () => {
    writeFileSync(
      at("connect.cjs"),
      `const { createRequire } = require("node:module");
const pg = createRequire(process.cwd() + "/package.json")("pg");
pg.Client.prototype.connect = function () {
  throw new Error("đã thử nối " + [this.host, this.port, this.user, this.database].join(" / "));
};`,
    );
    const args = ["restore", at("a.dump")];
    const node = ["--require", at("connect.cjs")];
    const accepted = cli(args, URL_WITH_PASSWORD, node);
    expect(accepted.stderr).toContain("đã thử nối 127.0.0.1 / 1 / quan tri / cơ_sở");
    const mismatch = cli(args, "postgres://u@127.0.0.1:1/cafe%40fixture", node);
    expect(mismatch.status).toBe(1);
    expect(mismatch.stderr).toMatch(/MIGRATION_DATABASE_URL/);
    expect(mismatch.stderr).not.toContain("đã thử nối");
  });

  it("đối chiếu máy chủ, cổng và tài khoản trước khi nối", () => {
    const env = pgEnv(URL_WITH_PASSWORD);
    const actual = { host: "127.0.0.1", port: 1, user: "quan tri", database: "cơ_sở" };
    expect(() => checkRestoreTarget(actual, env)).not.toThrow();
    for (const wrong of [{ host: "localhost" }, { port: 5432 }, { user: "postgres" }]) {
      expect(() => checkRestoreTarget({ ...actual, ...wrong }, env)).toThrow(/MIGRATION_DATABASE_URL/);
    }
    const list = "127.0.0.1,127.0.0.2";
    expect(() => checkRestoreTarget({ ...actual, host: list }, { ...env, PGHOST: list })).toThrow(/MIGRATION_DATABASE_URL/);
    expect(() => checkRestoreTarget({ ...actual, port: 0 }, { ...env, PGPORT: "0" })).toThrow(/MIGRATION_DATABASE_URL/);
  });

  it("ghim IP đã nối cho pg_restore và giữ tên máy chủ để kiểm TLS", () => {
    const env = pgEnv("postgres://u@may.invalid/d?sslmode=verify-full");
    const stream = new Socket();
    expect(() => pinRestoreAddress(env, stream)).toThrow(/không xác định được địa chỉ IP/);
    expect(() => pinRestoreAddress(env, new PassThrough())).toThrow(/không xác định được địa chỉ IP/);
    for (const address of ["192.0.2.1", "2001:db8::1"]) {
      Object.defineProperty(stream, "remoteAddress", { value: address, configurable: true });
      expect(pinRestoreAddress(env, stream)).toMatchObject({
        PGHOST: "may.invalid",
        PGHOSTADDR: address,
        PGSSLMODE: "verify-full",
      });
    }
    expect(env.PGHOSTADDR).toBeUndefined();
    const socket = pgEnv("postgres://u@/d?host=%2Fvar%2Frun");
    expect(pinRestoreAddress(socket, new Socket())).toMatchObject({ PGHOST: "/var/run", PGHOSTADDR: undefined });
  });

  it("máy chủ có nhiều địa chỉ đều không nối được thì vẫn nói vì sao", () => {
    writeFileSync(
      at("dns.cjs"),
      `const dns = require("node:dns");
const lookup = dns.lookup;
const both = [{ address: "127.0.0.1", family: 4 }, { address: "127.0.0.2", family: 4 }];
dns.lookup = (host, options, done) => (host === "hai.invalid" ? done(null, both) : lookup(host, options, done));
`,
    );
    const run = cli(["restore", at("a.dump")], "postgres://u@hai.invalid:1/d", ["--require", at("dns.cjs")]);
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/ECONNREFUSED 127\.0\.0\.1:1.*ECONNREFUSED 127\.0\.0\.2:1/);
    expect(run.stderr).not.toContain("    at ");
  });

  it("hiểu dấu -- của pnpm; thừa đối số hay tên tệp bắt đầu bằng - thì không sao lưu", () => {
    fakeTool("pg_dump", "echo du-lieu");
    expect(cli(["backup", "--", at("a.dump")], URL_WITH_PASSWORD).status).toBe(0);
    expect(read("a.dump")).toBe("du-lieu\n");
    rmSync(at("argv"));
    for (const args of [["backup"], ["backup", at("b"), at("c")], ["backup", "--", "-b"], ["backup", "--la", at("b")]]) {
      expect(cli(args, URL_WITH_PASSWORD).status, args.join(" ")).toBe(2);
    }
    expect(existsSync(at("argv"))).toBe(false);
  });

  it("lệnh không in mật khẩu hay chuỗi kết nối, kể cả khi không nối được", () => {
    fakeTool("pg_dump", "exit 1");
    for (const command of ["backup", "restore", "xoa"]) {
      const run = spawnSync(process.execPath, ["scripts/db-copy.ts", command, at("a.dump")], {
        encoding: "utf8",
        env: { ...process.env, MIGRATION_DATABASE_URL: URL_WITH_PASSWORD },
      });
      expect(run.status, command).not.toBe(0);
      const output = run.stdout + run.stderr;
      expect(output).not.toBe("");
      expect(output).not.toContain(PASSWORD);
      expect(output).not.toContain(encodeURIComponent(PASSWORD));
      expect(output).not.toContain("postgres://");
    }
  });
});

describe("sao lưu", () => {
  it("giữ tệp đích được tạo trong khi pg_dump đang chạy", () => {
    fakeTool("pg_dump", `echo khac > '${at("a.dump")}'`);
    expect(() => backup(pgEnv(URL_WITH_PASSWORD), at("a.dump"))).toThrow(/đã có/);
    expect(read("a.dump")).toBe("khac\n");
    expect(existsSync(at("a.dump.part"))).toBe(false);
  });

  it("tệp sao lưu chỉ chủ đọc được; mật khẩu không nằm trên dòng lệnh", () => {
    fakeTool("pg_dump", "echo du-lieu");
    backup(pgEnv(URL_WITH_PASSWORD), at("a.dump"));
    expect(read("a.dump")).toBe("du-lieu\n");
    expect(statSync(at("a.dump")).mode & 0o777).toBe(0o600);
    expect(read("argv")).toBe("--format=custom\n");
    expect(read("env")).toContain(`PGPASSWORD=${PASSWORD}\n`);
  });

  it("không đè tệp có sẵn", () => {
    fakeTool("pg_dump", "echo moi");
    writeFileSync(at("a.dump"), "cu");
    expect(() => backup(pgEnv(URL_WITH_PASSWORD), at("a.dump"))).toThrow(/đã có/);
    expect(read("a.dump")).toBe("cu");
  });

  it("còn tệp .part thì từ chối, giữ nguyên nó và nói cách xử lý", () => {
    fakeTool("pg_dump", "echo moi");
    writeFileSync(at("a.dump.part"), "dang ghi");
    expect(() => backup(pgEnv(URL_WITH_PASSWORD), at("a.dump"))).toThrow(/a\.dump\.part đã có.*xoá/);
    expect([read("a.dump.part"), existsSync(at("a.dump"))]).toEqual(["dang ghi", false]);
  });

  it("pg_dump lỗi hay không có thì không để lại tệp", () => {
    fakeTool("pg_dump", "echo nua; exit 1");
    expect(() => backup(pgEnv(URL_WITH_PASSWORD), at("a.dump"))).toThrow(/pg_dump/);
    vi.stubEnv("PATH", at("trong"));
    expect(() => backup(pgEnv(URL_WITH_PASSWORD), at("a.dump"))).toThrow(/không chạy được pg_dump/);
    expect([existsSync(at("a.dump")), existsSync(at("a.dump.part"))]).toEqual([false, false]);
  });

  it("pg_restore đọc tệp qua đầu vào, khôi phục trọn trong một giao dịch", () => {
    fakeTool("pg_restore", `cat > '${at("stdin")}'`);
    writeFileSync(at("a.dump"), "du-lieu");
    pgRestore(pgEnv(URL_WITH_PASSWORD), at("a.dump"));
    expect(read("stdin")).toBe("du-lieu");
    expect(read("argv")).toBe("--no-owner\n--single-transaction\n--dbname=cơ_sở\n");
    expect(() => pgRestore(pgEnv(URL_WITH_PASSWORD), at("khong-co"))).toThrow(/khong-co/);
  });

  it("từ chối tên CSDL có thể trở thành chuỗi kết nối", () => {
    fakeTool("pg_restore", "cat");
    writeFileSync(at("a.dump"), "du-lieu");
    for (const name of ["", "dbname=d", "postgres://may/d", "postgresql://may/d", "d\0khac"]) {
      expect(() => pgRestore({ ...process.env, PGDATABASE: name }, at("a.dump"))).toThrow(/tên CSDL/);
    }
    expect(existsSync(at("argv"))).toBe(false);
  });
});

/** Luôn là cụm nhúng riêng: chỉ cụm mới tinh mới chưa có hai vai trò. */
async function emptyDb(): Promise<SqlRunner & { close(): Promise<void> }> {
  const pglite = await PGlite.create();
  return {
    exec: async (text) => void (await pglite.exec(text)),
    rows: async (text) => (await pglite.query<Record<string, unknown>>(text)).rows,
    close: () => pglite.close(),
  };
}

/** Thay cho `pg_restore`: dựng lược đồ và một dòng dữ liệu. */
async function load(db: SqlRunner): Promise<void> {
  await migrate(db);
  await db.exec(`INSERT INTO organizations (id, name) VALUES ('00000000-0000-4000-8000-000000000001', 'Huế');
    INSERT INTO customers (org_id, full_name, phone, status, debt)
    VALUES ('00000000-0000-4000-8000-000000000001', 'Lê Ánh', '0900', 'active', 1)`);
}

describe("khôi phục", () => {
  it("từ chối bản sao thay bảng audit_log bằng view", async () => {
    const db = await emptyDb();
    try {
      await expect(
        restore(db, async () => {
          await load(db);
          await db.exec("DROP TABLE audit_log; CREATE VIEW audit_log AS SELECT 1 AS id");
        }),
      ).rejects.toThrow(/audit_log: thiếu bảng/);
    } finally {
      await db.close();
    }
  });

  it.each(["DROP TABLE app_migrations", "DELETE FROM app_migrations WHERE name = '0001_base.sql'"])(
    "từ chối bản sao mất lịch sử migration (%s)",
    async (damage) => {
      const db = await emptyDb();
      try {
        await expect(
          restore(db, async () => {
            await load(db);
            await db.exec(`DROP TABLE sign_in_attempts; ${damage}`);
          }),
        ).rejects.toThrow(/app_migrations/);
      } finally {
        await db.close();
      }
    },
  );

  it.each(["0003", "0005"])("đã ghi migration %s_sign_in_attempts thì phải còn bảng đếm đăng nhập", async (number) => {
    const db = await emptyDb();
    try {
      await expect(
        restore(db, async () => {
          await load(db);
          await db.exec(`UPDATE app_migrations SET name = '${number}_sign_in_attempts.sql' WHERE name LIKE '0003%';
            DROP TABLE sign_in_attempts`);
        }),
      ).rejects.toThrow(/sign_in_attempts:.*thiếu bảng/);
    } finally {
      await db.close();
    }
  });

  it("khôi phục được bản sao từ trước migration 0003", async () => {
    const db = await emptyDb();
    try {
      const counts = await restore(db, async () => {
        await load(db);
        await db.exec("DROP TABLE sign_in_attempts; DELETE FROM app_migrations WHERE name = '0003_sign_in_attempts.sql'");
      });
      expect(counts).toContain("customers: 1");
      expect(await migrate(db)).toEqual(["0003_sign_in_attempts.sql"]);
      await checkRestored(db);
    } finally {
      await db.close();
    }
  });

  it("dựng vai trò trước khi nạp, nạp xong thì đếm dòng từng bảng", async () => {
    const db = await emptyDb();
    try {
      await db.exec("SET idle_session_timeout = '2s'");
      const counts = await restore(db, async () => {
        // Kết nối kiểm tra rảnh suốt lúc nạp: không để máy chủ cắt nó.
        expect(await db.rows("SHOW idle_session_timeout")).toEqual([{ idle_session_timeout: "0" }]);
        const roles = await db.rows("SELECT rolname FROM pg_roles WHERE rolname IN ('app_rw', 'app_auth') AND NOT rolcanlogin");
        expect(roles).toHaveLength(2);
        await load(db);
      });
      expect(counts).toEqual(expect.arrayContaining(["customers: 1", "organizations: 1", "user: 0"]));
    } finally {
      await db.close();
    }
  });

  it("CSDL đã có dữ liệu thì từ chối, không chạm vào", async () => {
    for (const sql of [
      "CREATE TABLE cu (id int)",
      "CREATE SCHEMA khac",
      "CREATE TYPE muc AS ENUM ('a')",
      "CREATE FUNCTION f() RETURNS int LANGUAGE sql AS 'SELECT 1'",
    ]) {
      const db = await emptyDb();
      try {
        await db.exec(sql);
        const nap = vi.fn();
        await expect(restore(db, nap), sql).rejects.toThrow(/đã có dữ liệu/);
        expect(nap).not.toHaveBeenCalled();
      } finally {
        await db.close();
      }
    }
  });

  it("bản khôi phục mất cô lập hoặc sai quyền thì báo lỗi", async () => {
    const db = await emptyDb();
    try {
      await expect(
        restore(db, () => load(db).then(() => db.exec("ALTER TABLE customers NO FORCE ROW LEVEL SECURITY"))),
      ).rejects.toThrow(/customers: RLS/);
      await db.exec("ALTER TABLE customers FORCE ROW LEVEL SECURITY");
      await checkRestored(db);
      const breaks: [string, string, RegExp][] = [
        ["ALTER TABLE customers DISABLE ROW LEVEL SECURITY", "ALTER TABLE customers ENABLE ROW LEVEL SECURITY", /customers: RLS/],
        ["REVOKE SELECT ON customers FROM app_rw", "GRANT SELECT ON customers TO app_rw", /customers: quyền/],
        ["GRANT SELECT ON customers TO app_auth", "REVOKE SELECT ON customers FROM app_auth", /customers: quyền/],
        ["GRANT UPDATE ON audit_log TO app_rw", "REVOKE UPDATE ON audit_log FROM app_rw", /audit_log: quyền/],
        ['REVOKE SELECT ON "session" FROM app_auth', 'GRANT SELECT ON "session" TO app_auth', /session: quyền/],
        [
          "REVOKE SELECT ON sign_in_attempts FROM app_auth",
          "GRANT SELECT ON sign_in_attempts TO app_auth",
          /sign_in_attempts: quyền/,
        ],
        [
          "GRANT UPDATE ON sign_in_attempts TO app_rw",
          "REVOKE UPDATE ON sign_in_attempts FROM app_rw",
          /sign_in_attempts: quyền/,
        ],
        ["GRANT SELECT ON members TO app_rw", "REVOKE SELECT ON members FROM app_rw", /members: quyền/],
        ["ALTER ROLE app_rw BYPASSRLS", "ALTER ROLE app_rw NOBYPASSRLS", /app_rw: vai trò/],
        [
          "DROP POLICY customers_same_org ON customers",
          "CREATE POLICY customers_same_org ON customers USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org())",
          /customers: RLS/,
        ],
        ["ALTER TABLE audit_log RENAME TO khac", "ALTER TABLE khac RENAME TO audit_log", /audit_log: thiếu bảng/],
        ["GRANT DELETE ON audit_log TO app_rw", "REVOKE DELETE ON audit_log FROM app_rw", /audit_log: quyền/],
        ["GRANT TRUNCATE ON audit_log TO app_rw", "REVOKE TRUNCATE ON audit_log FROM app_rw", /audit_log: quyền/],
        ["GRANT TRUNCATE ON customers TO app_rw", "REVOKE TRUNCATE ON customers FROM app_rw", /customers: quyền/],
        ["GRANT TRUNCATE ON customers TO app_auth", "REVOKE TRUNCATE ON customers FROM app_auth", /customers: quyền/],
        [
          "ALTER TABLE customers RENAME org_id TO o; ALTER TABLE audit_log RENAME org_id TO o",
          "ALTER TABLE customers RENAME o TO org_id; ALTER TABLE audit_log RENAME o TO org_id",
          /không có bảng nghiệp vụ nào/,
        ],
        ["GRANT INSERT ON customers TO app_auth", "REVOKE INSERT ON customers FROM app_auth", /customers: quyền/],
        ['REVOKE DELETE ON "session" FROM app_auth', 'GRANT DELETE ON "session" TO app_auth', /session: quyền/],
        ["REVOKE INSERT ON organizations FROM app_auth", "GRANT INSERT ON organizations TO app_auth", /organizations: quyền/],
        ['GRANT TRUNCATE ON "user" TO app_auth', 'REVOKE TRUNCATE ON "user" FROM app_auth', /user: quyền/],
        ["GRANT INSERT, UPDATE ON members TO app_rw", "REVOKE INSERT, UPDATE ON members FROM app_rw", /members: quyền/],
        ["ALTER ROLE app_auth BYPASSRLS", "ALTER ROLE app_auth NOBYPASSRLS", /app_auth: vai trò/],
        ['ALTER TABLE "account" RENAME TO khac', 'ALTER TABLE khac RENAME TO "account"', /account: quyền/],
      ];
      for (const [broken, fixed, message] of breaks) {
        await db.exec(broken);
        await expect(checkRestored(db), broken).rejects.toThrow(message);
        await db.exec(fixed);
      }
      await checkRestored(db);
    } finally {
      await db.close();
    }
  });

  it("bảng có trigger, phân vùng, chính sách cần thêm ngữ cảnh hay chỉ cho đọc không bị báo sai", async () => {
    const db = await emptyDb();
    try {
      const rls = (
        table: string,
      ) => `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY; ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY p ON ${table} USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
        GRANT SELECT, INSERT ON ${table} TO app_rw;`;
      const counts = await restore(db, async () => {
        await load(db);
        await db.exec(`CREATE FUNCTION phone_ok() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
            IF NEW.phone IS NULL THEN RAISE EXCEPTION 'thiếu số điện thoại'; END IF; RETURN NEW; END $$;
          CREATE TRIGGER phone_ok BEFORE INSERT ON customers FOR EACH ROW EXECUTE FUNCTION phone_ok();
          CREATE TABLE visits (org_id uuid NOT NULL, at timestamptz NOT NULL) PARTITION BY RANGE (at);
          CREATE TABLE visits_2026 PARTITION OF visits FOR VALUES FROM ('2026-01-01') TO ('2027-01-01');
          CREATE TABLE notes (org_id uuid NOT NULL, author uuid DEFAULT current_setting('app.none')::uuid);
          ${rls("visits")} ${rls("visits_2026")} ${rls("notes")} REVOKE INSERT ON notes FROM app_rw;
          CREATE POLICY mine ON notes AS RESTRICTIVE FOR SELECT USING (current_setting('app.none') <> '')`);
      });
      expect(counts).toEqual(expect.arrayContaining(["customers: 1", "notes: 0", "visits: 0"]));
    } finally {
      await db.close();
    }
  });
});
