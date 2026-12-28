import { readFileSync } from "node:fs";

import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createTestDb, MIGRATIONS, readDownSql } from "./helpers";

import { TAGS } from "./migration-fixtures";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  t = await createTestDb();
});
afterEach(async () => {
  await t.client.close();
});

const migration = readFileSync(`${MIGRATIONS}/0038_member_user_fk.sql`, "utf8");

describe("ràng buộc thành viên và người dùng [AUD-SEC-006]", () => {
  it("từ chối thành viên không có user và không xóa user còn membership", async () => {
    await t.client.exec(`
      insert into "user" (id, name, email, email_verified, created_at, updated_at)
        values ('fk-user', 'Test', 'fk-user@example.test', false, now(), now());
      insert into workspaces (id, name) values ('00000000-0000-4000-8000-000000000001', 'Test');
      insert into members (workspace_id, user_id, role)
        values ('00000000-0000-4000-8000-000000000001', 'fk-user', 'owner');
    `);
    await expect(
      t.client.exec(`delete from "user" where id = 'fk-user'`),
    ).rejects.toMatchObject({ code: "23001" });
    await expect(
      t.client.exec(
        `insert into members (workspace_id, user_id, role) values ('00000000-0000-4000-8000-000000000001', 'missing', 'member')`,
      ),
    ).rejects.toMatchObject({ code: "23503" });
    const { rows } = await t.client.query(`select user_id from members`);
    expect(rows).toEqual([{ user_id: "fk-user" }]);
  });

  it("migration gặp thành viên mồ côi thì dừng, không tự xóa dữ liệu cũ", async () => {
    await t.client.exec(`
      alter table members drop constraint members_user_id_user_id_fk;
      insert into workspaces (id, name) values ('00000000-0000-4000-8000-000000000002', 'Existing');
      insert into members (workspace_id, user_id, role)
        values ('00000000-0000-4000-8000-000000000002', 'orphan', 'owner');
    `);
    await expect(t.client.exec(migration)).rejects.toMatchObject({
      code: "23503",
    });
    const { rows } = await t.client.query(`select user_id, role from members`);
    expect(rows).toEqual([{ user_id: "orphan", role: "owner" }]);
  });

  it("lùi rồi tiến lại trên dữ liệu hợp lệ giữ membership và tái lập ràng buộc", async () => {
    await t.client.exec(`
      insert into "user" (id, name, email, email_verified, created_at, updated_at)
        values ('rollback-user', 'Test', 'rollback@example.test', false, now(), now());
      insert into workspaces (id, name) values ('00000000-0000-4000-8000-000000000003', 'Test');
      insert into members (workspace_id, user_id, role)
        values ('00000000-0000-4000-8000-000000000003', 'rollback-user', 'owner');
    `);
    // Lùi mọi migration sau 0038 để journal không khiến migrator bỏ qua khóa ngoại.
    const index = TAGS.indexOf("0038_member_user_fk");
    expect(index).toBeGreaterThanOrEqual(0);
    for (const tag of TAGS.slice(index).reverse())
      await t.client.exec(readDownSql(tag));
    await migrate(t.db, { migrationsFolder: MIGRATIONS });
    const { rows } = await t.client.query(`select user_id, role from members`);
    expect(rows).toEqual([{ user_id: "rollback-user", role: "owner" }]);
    await expect(
      t.client.exec(`delete from "user" where id = 'rollback-user'`),
    ).rejects.toMatchObject({ code: "23001" });
  });
});
