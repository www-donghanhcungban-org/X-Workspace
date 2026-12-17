import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "../../src/auth/errors";
import {
  auditEvents,
  members,
  workspaceFeatures,
  workspaces,
} from "../../src/db/schema";
import { MODULES } from "../../src/modules/registry";
import { setModuleState } from "../../src/modules/state-writer";
import { createTestDb, seedTestUsers } from "../db/helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
let workspaceId: string;
beforeEach(async () => {
  t = await createTestDb();
  await seedTestUsers(t.db, ["admin", "member", "owner"]);
  const [workspace] = await t.db
    .insert(workspaces)
    .values({ name: "A" })
    .returning({ id: workspaces.id });
  workspaceId = workspace!.id;
  await t.db.insert(members).values([
    { workspaceId: workspaceId!, userId: "owner", role: "owner" },
    { workspaceId: workspaceId!, userId: "admin", role: "admin" },
    { workspaceId: workspaceId!, userId: "member", role: "member" },
  ]);
});
afterEach(async () => {
  await t.client.close();
});

const args = (actorId: string, id = "core.inbox", enabled = true) => ({
  workspaceId: workspaceId!,
  actorId,
  id,
  enabled,
});

describe("ghi trạng thái module", () => {
  it("từ chối thành viên thường và người ngoài trước khi tiết lộ module", async () => {
    for (const actor of ["member", "stranger"]) {
      await expect(
        setModuleState(t.db, args(actor, "unknown.invalid")),
      ).rejects.toBeInstanceOf(ForbiddenError);
    }
  });
  it("không tắt module lõi khi các đường truy cập chưa được bảo vệ", async () => {
    await expect(
      setModuleState(t.db, args("owner", "core.inbox", false)),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await t.db.select().from(workspaceFeatures)).toEqual([]);
    expect(await t.db.select().from(auditEvents)).toEqual([]);
  });
  it("retail.stores bật và tắt được (disableSafe, D-139); mỗi lần đổi có audit, lặp cùng giá trị không audit", async () => {
    await setModuleState(t.db, args("admin", "retail.stores", true));
    await setModuleState(t.db, args("admin", "retail.stores", true));
    expect(
      (await t.db.select().from(workspaceFeatures)).map((r) => [
        r.featureKey,
        r.enabled,
      ]),
    ).toEqual([["retail.stores", true]]);
    await setModuleState(t.db, args("owner", "retail.stores", false));
    expect(
      (await t.db.select().from(workspaceFeatures)).map((r) => r.enabled),
    ).toEqual([false]);
    expect(
      (await t.db.select().from(auditEvents)).map((r) => r.action),
    ).toEqual(["feature.enabled", "feature.disabled"]);
    // Thành viên thường vẫn không đổi được.
    await expect(
      setModuleState(t.db, args("member", "retail.stores", true)),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("không bật module chưa triển khai hoặc bị cấu hình hệ thống chặn", async () => {
    // Sổ tiêm vào: `retail.stores` đã triển khai ở sổ thật (D-139).
    const unimplemented = MODULES.map((m) =>
      m.id === "retail.stores" ? { ...m, implemented: false } : m,
    );
    await expect(
      setModuleState(t.db, {
        ...args("admin", "retail.stores"),
        registry: unimplemented,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      setModuleState(t.db, {
        ...args("admin"),
        availabilityConfig: "core.posts",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
  it("hoàn tác cờ nếu ghi audit thất bại", async () => {
    await t.db.insert(workspaceFeatures).values({
      workspaceId: workspaceId!,
      featureKey: "core.inbox",
      enabled: false,
      updatedBy: "owner",
    });
    await t.client
      .exec(`create function reject_feature_audit() returns trigger language plpgsql as $$ begin raise exception 'audit unavailable'; end $$;
      create trigger reject_feature_audit before insert on audit_events for each row execute function reject_feature_audit();`);
    await expect(setModuleState(t.db, args("owner"))).rejects.toThrow();
    const rows = await t.db.select().from(workspaceFeatures);
    expect(rows[0]?.enabled).toBe(false);
    expect(await t.db.select().from(auditEvents)).toEqual([]);
  });
  it("khôi phục cờ lõi bị tắt và ghi audit, lặp lại không ghi thêm", async () => {
    await t.db.insert(workspaceFeatures).values({
      workspaceId: workspaceId!,
      featureKey: "core.inbox",
      enabled: false,
      updatedBy: "owner",
      config: { secret: "private" },
    });
    await setModuleState(t.db, args("admin"));
    await setModuleState(t.db, args("admin"));
    const rows = await t.db.select().from(workspaceFeatures);
    const events = await t.db.select().from(auditEvents);
    expect(rows[0]?.enabled).toBe(true);
    expect(rows[0]?.config).toEqual({ secret: "private" });
    expect(events).toHaveLength(1);
    expect(events[0]?.action).toBe("feature.enabled");
    expect(JSON.stringify(events)).not.toContain("private");
  });
});
