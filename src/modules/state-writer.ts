import { eq } from "drizzle-orm";

import { recordAudit } from "../audit/record";
import { requireAction } from "../auth/access";
import { ValidationError } from "../auth/errors";
import { workspaceFeatures, workspaces } from "../db/schema";
import type { Db } from "../db/types";
import { isModuleEnabled, parseAvailableModules } from "./availability";
import { MODULES, type ModuleDefinition } from "./registry";

/** Cấu hình availability phải do server cung cấp, không lấy trực tiếp từ yêu cầu. */
export async function setModuleState(
  db: Db,
  input: {
    workspaceId: string;
    actorId: string;
    id: string;
    enabled: boolean;
    availabilityConfig?: string;
    /** Chỉ để test tiêm sổ đăng ký khác; chạy thật luôn dùng `MODULES`. */
    registry?: readonly ModuleDefinition[];
  },
): Promise<void> {
  const registry = input.registry ?? MODULES;
  await db.transaction(async (tx) => {
    const scopedDb = tx as unknown as Db;
    await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, input.workspaceId))
      .for("no key update");
    await requireAction(
      scopedDb,
      input.actorId,
      input.workspaceId,
      "modules.manage",
    );
    const entry = registry.find((module) => module.id === input.id);
    if (!entry || typeof input.enabled !== "boolean")
      throw new ValidationError("Module hoặc trạng thái không hợp lệ");
    // Chưa có cổng route/job/search: không được ghi cờ tắt module đã triển khai, trừ module `disableSafe` (D-139).
    if (!input.enabled && entry.implemented && !entry.disableSafe)
      throw new ValidationError("Module chưa hỗ trợ tắt an toàn");
    if (input.enabled && !entry.implemented)
      throw new ValidationError("Module chưa được triển khai");
    const available = parseAvailableModules(input.availabilityConfig, registry);
    const rows = await tx
      .select({
        id: workspaceFeatures.featureKey,
        enabled: workspaceFeatures.enabled,
      })
      .from(workspaceFeatures)
      .where(eq(workspaceFeatures.workspaceId, input.workspaceId));
    const flags = new Map(rows.map((row) => [row.id, row.enabled]));
    const old = flags.get(input.id) ?? entry.defaultEnabled;
    flags.set(input.id, input.enabled);
    // Tính cả phụ thuộc và phát hiện các cờ không hợp lệ, kể cả thao tác tắt.
    const effective = isModuleEnabled({
      id: input.id,
      registry,
      available,
      workspaceFlags: flags,
    });
    if (input.enabled && !effective)
      throw new ValidationError("Module hoặc phụ thuộc chưa khả dụng");
    if (old === input.enabled) return;
    await tx
      .insert(workspaceFeatures)
      .values({
        workspaceId: input.workspaceId,
        featureKey: input.id,
        enabled: input.enabled,
        updatedBy: input.actorId,
      })
      .onConflictDoUpdate({
        target: [workspaceFeatures.workspaceId, workspaceFeatures.featureKey],
        set: {
          enabled: input.enabled,
          updatedBy: input.actorId,
          updatedAt: new Date(),
        },
      });
    await recordAudit(scopedDb, {
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      action: input.enabled ? "feature.enabled" : "feature.disabled",
      targetType: "module",
      targetId: input.id,
      reason: `enabled=${input.enabled}`,
    });
  });
}
