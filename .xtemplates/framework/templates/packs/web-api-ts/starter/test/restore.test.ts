// Sao lưu → khôi phục vào cơ sở mới → dữ liệu, đăng nhập và RLS còn đúng (research §5: rollback/restore).
// Công cụ: `pg_dump`/`pg_restore` trên PATH, hoặc PG_TOOLS_CONTAINER=<container Postgres> để chạy qua `docker exec`
// (bản công cụ phải ≥ bản server — chạy trong chính container server là chắc nhất).
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createDb, withTenant } from "../src/db.ts";
import {
  admin,
  adminUrl,
  call,
  dbUrl,
  dropDatabase,
  type Fresh,
  freshDatabase,
  loginAs,
  openAs,
  seedTenant,
  serve,
} from "./helpers.ts";

function pgTool(tool: "pg_dump" | "pg_restore", db: string, args: string[], input?: Buffer): Buffer {
  const container = process.env.PG_TOOLS_CONTAINER;
  const user = decodeURIComponent(new URL(adminUrl()).username || "postgres");
  const [cmd, argv] = container
    ? ["docker", ["exec", "-i", container, tool, "-U", user, "-d", db, ...args]]
    : [tool, [`--dbname=${dbUrl(db)}`, ...args]];
  return execFileSync(cmd, argv, { input, maxBuffer: 256 * 1024 * 1024 });
}

let src: Fresh;
let restoredName: string;
let restored: Fresh | undefined;

beforeAll(async () => {
  src = await freshDatabase();
  restoredName = `r_${randomBytes(6).toString("hex")}`;
});

afterAll(async () => {
  await dropDatabase(src);
  if (restored) {
    await dropDatabase(restored);
  }
});

it("dữ liệu và quyền còn đúng sau khi khôi phục", async () => {
  const a = await seedTenant(src.owner, "a");
  const b = await seedTenant(src.owner, "b");
  await withTenant(src.db, a.id, (tx) =>
    tx.insertInto("notes").values({ body: "trước sao lưu", created_by: a.userId }).execute(),
  );

  const dump = pgTool("pg_dump", src.name, ["--format=custom", "--no-owner"]);
  expect(dump.length).toBeGreaterThan(0);
  await admin(`CREATE DATABASE ${restoredName}`);
  // Khôi phục khi cụm chưa có hai vai trò thì mất mọi quyền đã cấp; `--no-privileges` cho đúng trạng thái đó. Cách sửa
  // trong README: khôi phục lại vào một database trống.
  pgTool("pg_restore", restoredName, ["--no-owner", "--no-privileges", "--exit-on-error"], dump);
  const broken = createDb(dbUrl(restoredName));
  await expect(openAs(restoredName, broken)).rejects.toThrow(/mất quyền/);
  await broken.destroy();
  await admin(`DROP DATABASE ${restoredName}`);
  await admin(`CREATE DATABASE ${restoredName}`);
  pgTool("pg_restore", restoredName, ["--no-owner", "--exit-on-error"], dump);

  // Bản sao mang theo quyền của `app_runtime`; tài khoản đăng nhập là của cụm nên tạo lại như khi dựng cụm mới.
  restored = await openAs(restoredName, createDb(dbUrl(restoredName)));
  const { db } = restored;
  const { base, close } = await serve(db);
  try {
    const ta = await loginAs(base, a);
    const tb = await loginAs(base, b);
    const listA = await call(base, "GET", "/v1/notes", undefined, ta);
    expect((listA.json.notes as { body: string }[]).map((n) => n.body)).toEqual(["trước sao lưu"]);
    expect((await call(base, "GET", "/v1/notes", undefined, tb)).json.notes).toEqual([]);
    const seenByB = await withTenant(db, b.id, (tx) => tx.selectFrom("notes").selectAll().execute());
    expect(seenByB).toEqual([]);
  } finally {
    await close();
  }
});
