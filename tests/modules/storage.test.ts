import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { workspaceFeatures, workspaces } from "../../src/db/schema";
import { createTestDb, MIGRATIONS, readDownSql } from "../db/helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
let a: string;
let b: string;
beforeEach(async () => {
  t = await createTestDb();
  [a, b] = (
    await t.db
      .insert(workspaces)
      .values([{ name: "A" }, { name: "B" }])
      .returning({ id: workspaces.id })
  ).map((x) => x.id) as [string, string];
});
afterEach(async () => {
  await t.client.close();
});

const row = (workspaceId: string) => ({
  workspaceId,
  featureKey: "core.inbox",
  updatedBy: "user-1",
});

describe("bảng cờ workspace", () => {
  it("[F-006/AC-07] cùng khóa ở hai workspace, không được trùng trong một workspace", async () => {
    await t.db
      .insert(workspaceFeatures)
      .values([{ ...row(a), enabled: true }, row(b)]);
    expect(
      (await t.db.select().from(workspaceFeatures))
        .map((x) => x.enabled)
        .sort(),
    ).toEqual([false, true]);
    await expect(
      t.db.insert(workspaceFeatures).values(row(a)),
    ).rejects.toThrow();
  });
  it("[F-006/AC-08] xoá workspace chỉ xoá cờ của workspace đó", async () => {
    await t.db.insert(workspaceFeatures).values([row(a), row(b)]);
    await t.db.delete(workspaces).where(eq(workspaces.id, a));
    expect(
      (await t.db.select().from(workspaceFeatures)).map((x) => x.workspaceId),
    ).toEqual([b]);
  });
  it("[F-006/AC-09] ràng buộc khóa, người cập nhật và object JSON", async () => {
    await expect(
      t.db.insert(workspaceFeatures).values({ ...row(a), featureKey: "" }),
    ).rejects.toThrow();
    await expect(
      t.db.insert(workspaceFeatures).values({ ...row(a), updatedBy: "" }),
    ).rejects.toThrow();
    await expect(
      t.client.query(
        "insert into workspace_features (workspace_id, feature_key, updated_by, config) values ($1, $2, $3, $4::jsonb)",
        [a, "core.inbox", "user-1", "[]"],
      ),
    ).rejects.toThrow();
  });
  it("[F-006/AC-10] lùi và tiến lại giữ workspace cũ, không giữ cờ bị lùi", async () => {
    await t.db.insert(workspaceFeatures).values(row(a));
    // Lùi các migration mới hơn trước để sổ migrator và schema luôn cùng mốc.
    const journal = JSON.parse(
      readFileSync(`${MIGRATIONS}/meta/_journal.json`, "utf8"),
    ) as {
      entries: { tag: string }[];
    };
    const tags = journal.entries.map((entry) => entry.tag);
    const index = tags.indexOf("0027_workspace_features");
    expect(index).toBeGreaterThanOrEqual(0);
    for (const tag of tags.slice(index + 1).reverse())
      await t.client.exec(readDownSql(tag));
    await t.client.exec(readDownSql("0027_workspace_features"));
    expect(
      (await t.db.select().from(workspaces)).map((x) => x.id).sort(),
    ).toEqual([a, b].sort());
    await migrate(t.db, { migrationsFolder: MIGRATIONS });
    expect(await t.db.select().from(workspaceFeatures)).toEqual([]);
  });
});
