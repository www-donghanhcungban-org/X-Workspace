import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "../../src/auth/errors";
import { members, workspaceFeatures, workspaces } from "../../src/db/schema";
import { readModuleStates } from "../../src/modules/state-reader";
import { createTestDb, seedTestUsers } from "../db/helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
let a: string;
let b: string;
beforeEach(async () => {
  t = await createTestDb();
  await seedTestUsers(t.db, ["member-a", "owner-b"]);
  [a, b] = (
    await t.db
      .insert(workspaces)
      .values([{ name: "A" }, { name: "B" }])
      .returning({ id: workspaces.id })
  ).map((x) => x.id) as [string, string];
  await t.db.insert(members).values([
    { workspaceId: a, userId: "member-a", role: "member" },
    { workspaceId: b, userId: "owner-b", role: "owner" },
  ]);
});
afterEach(async () => {
  await t.client.close();
});

describe("đọc trạng thái module", () => {
  it("[F-006/AC-17] thành viên xem trạng thái không nhận cấu hình", async () => {
    await t.db.insert(workspaceFeatures).values({
      workspaceId: a,
      featureKey: "core.inbox",
      enabled: false,
      updatedBy: "owner",
      config: { secret: "hidden" },
    });
    const result = await readModuleStates(t.db, {
      workspaceId: a,
      actorId: "member-a",
    });
    expect(result.find((entry) => entry.id === "core.inbox")?.enabled).toBe(
      false,
    );
    expect(JSON.stringify(result)).not.toContain("hidden");
  });
  it("[F-006/AC-18] người ngoài không đọc được", async () => {
    await expect(
      readModuleStates(t.db, { workspaceId: a, actorId: "owner-b" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("[F-006/AC-19] cờ workspace khác không ảnh hưởng", async () => {
    await t.db.insert(workspaceFeatures).values({
      workspaceId: a,
      featureKey: "core.inbox",
      enabled: false,
      updatedBy: "owner",
    });
    const result = await readModuleStates(t.db, {
      workspaceId: b,
      actorId: "owner-b",
    });
    expect(result.find((entry) => entry.id === "core.inbox")?.enabled).toBe(
      true,
    );
  });
  it("[F-006/AC-20] từ chối dữ liệu có khóa không biết", async () => {
    await t.db.insert(workspaceFeatures).values({
      workspaceId: a,
      featureKey: "unknown.item",
      enabled: true,
      updatedBy: "owner",
    });
    await expect(
      readModuleStates(t.db, { workspaceId: a, actorId: "member-a" }),
    ).rejects.toThrow("invalid_workspace_module_flag");
  });
});
