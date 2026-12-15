import { randomBytes } from "node:crypto";

import pg from "pg";
import { describe, expect, it } from "vitest";

import { dropTestDatabase } from "./drop-test-db";

// Chạy khi có Postgres thật (CI luôn có; tests/config/ci-postgres.test.ts giữ điều đó).
const ADMIN_URL = process.env.TEST_DATABASE_URL;
const d = ADMIN_URL ? describe : describe.skip;

describe("dropTestDatabase: kiểm đầu vào (không cần Postgres)", () => {
  it.each([
    "",
    "a b",
    "x; drop database y",
    "Có-Dấu",
    "1abc",
    "a-b",
    "abc\n",
    `a${"b".repeat(63)}`, // 64 ký tự: vượt giới hạn 63 của Postgres
  ])("từ chối tên không phải định danh an toàn: %j", async (name) => {
    // kiểm tên chạy TRƯỚC khi nối mạng: URL không dùng được cũng không ảnh hưởng.
    await expect(dropTestDatabase(undefined, name)).rejects.toThrow(
      /tên DB không hợp lệ/,
    );
  });

  it("chấp nhận tên dài đúng 63 ký tự (chỉ kiểm tên; không nối mạng ở bước kiểm)", async () => {
    // URL cố ý không hợp lệ: nếu tên bị từ chối thì lỗi sẽ là "tên DB không hợp lệ", không phải lỗi kết nối.
    await expect(
      dropTestDatabase("postgres://127.0.0.1:1/x", `a${"b".repeat(62)}`),
    ).rejects.not.toThrow(/tên DB không hợp lệ/);
  });

  it.each([
    [Number.NaN, 50],
    [Number.POSITIVE_INFINITY, 50],
    [5000, Number.NaN],
    [5000, 0],
    [5000, -1],
  ])(
    "từ chối waitMs=%s stepMs=%s không hữu hạn hoặc không dương",
    async (waitMs, stepMs) => {
      await expect(
        dropTestDatabase(undefined, "xw_drop_ok", { waitMs, stepMs }),
      ).rejects.toThrow(/waitMs\/stepMs/);
    },
  );
});

d("dropTestDatabase trên Postgres thật", () => {
  async function createDb(name: string): Promise<string> {
    const admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    await admin.query(`create database ${name}`);
    await admin.end();
    const u = new URL(ADMIN_URL!);
    u.pathname = `/${name}`;
    return u.toString();
  }
  const exists = async (name: string) => {
    const admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    const { rows } = await admin.query(
      "select 1 from pg_database where datname = $1",
      [name],
    );
    await admin.end();
    return rows.length > 0;
  };

  it("xoá DB đã đóng hết kết nối; gọi lần hai (DB không còn) vẫn không lỗi", async () => {
    const name = `xw_drop_${randomBytes(4).toString("hex")}`;
    const url = await createDb(name);
    const pool = new pg.Pool({ connectionString: url, max: 3 });
    await pool.query("select 1");
    await pool.end();
    await dropTestDatabase(ADMIN_URL, name);
    expect(await exists(name)).toBe(false);
    await expect(dropTestDatabase(ADMIN_URL, name)).resolves.toBeUndefined();
  });

  it("đợi kết nối đang đóng rồi mới xoá, không để lỗi 57P01 lọt ra", async () => {
    const name = `xw_drop_${randomBytes(4).toString("hex")}`;
    const url = await createDb(name);
    const client = new pg.Client({ connectionString: url });
    // Tự ghi lại lỗi để test kiểm trực tiếp, không dựa vào việc vitest coi uncaught exception là đỏ.
    const errors: unknown[] = [];
    client.on("error", (e) => errors.push(e));
    await client.connect();
    // Đóng trễ 300 ms: lúc đó xoá đã bắt đầu đợi.
    const closing = new Promise<void>((resolve) =>
      setTimeout(() => void client.end().then(resolve), 300),
    );
    const started = Date.now();
    await dropTestDatabase(ADMIN_URL, name);
    // Đo NGAY sau khi xoá, trước khi chờ `closing`: nếu helper không đợi, giá trị này ~0 ms và test đỏ.
    const elapsed = Date.now() - started;
    await closing;
    expect(elapsed).toBeGreaterThanOrEqual(250);
    expect(errors).toEqual([]);
    expect(await exists(name)).toBe(false);
  });

  it("kết nối bị bỏ quên quá hạn đợi: vẫn xoá được nhờ with (force)", async () => {
    const name = `xw_drop_${randomBytes(4).toString("hex")}`;
    const url = await createDb(name);
    const client = new pg.Client({ connectionString: url });
    // Không có bộ lắng nghe này thì 57P01 từ with (force) thành uncaught exception — đúng thứ helper bảo vệ.
    client.on("error", () => undefined);
    await client.connect();
    await dropTestDatabase(ADMIN_URL, name, { waitMs: 150, stepMs: 25 });
    expect(await exists(name)).toBe(false);
  });
});
