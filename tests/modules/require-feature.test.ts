import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { workspaceFeatures, workspaces } from "../../src/db/schema";
import {
  FeatureDisabledError,
  requireFeature,
} from "../../src/modules/require-feature";
import { createTestDb } from "../db/helpers";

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
  ).map((row) => row.id) as [string, string];
});
afterEach(async () => {
  await t.client.close();
});

describe("kiểm module phía server", () => {
  it("đọc lại cờ theo workspace, không lấy cờ workspace khác", async () => {
    await requireFeature(t.db, { workspaceId: a, id: "core.inbox" });
    await t.db.insert(workspaceFeatures).values({
      workspaceId: a,
      featureKey: "core.inbox",
      enabled: false,
      updatedBy: "owner",
    });
    await expect(
      requireFeature(t.db, { workspaceId: a, id: "core.inbox" }),
    ).rejects.toBeInstanceOf(FeatureDisabledError);
    await requireFeature(t.db, { workspaceId: b, id: "core.inbox" });
  });
  it("từ chối workspace không tồn tại và module chưa triển khai", async () => {
    await expect(
      requireFeature(t.db, {
        workspaceId: "00000000-0000-0000-0000-000000000000",
        id: "core.inbox",
      }),
    ).rejects.toBeInstanceOf(FeatureDisabledError);
    await expect(
      requireFeature(t.db, {
        workspaceId: a,
        id: "retail.stores",
        availabilityConfig: "all",
      }),
    ).rejects.toBeInstanceOf(FeatureDisabledError);
  });
  it("không cho cờ workspace vượt cờ hệ thống", async () => {
    await expect(
      requireFeature(t.db, {
        workspaceId: a,
        id: "core.inbox",
        availabilityConfig: "core.posts",
      }),
    ).rejects.toBeInstanceOf(FeatureDisabledError);
  });
  it("từ chối module lạ hoặc dữ liệu cờ lạ", async () => {
    await expect(
      requireFeature(t.db, { workspaceId: a, id: "unknown.item" }),
    ).rejects.toThrow("unknown_module");
    await t.db.insert(workspaceFeatures).values({
      workspaceId: a,
      featureKey: "unknown.item",
      updatedBy: "owner",
    });
    await expect(
      requireFeature(t.db, { workspaceId: a, id: "core.inbox" }),
    ).rejects.toThrow("invalid_workspace_module_flag");
  });
});
