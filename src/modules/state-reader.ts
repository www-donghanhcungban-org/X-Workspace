import { eq } from "drizzle-orm";

import { ForbiddenError } from "../auth/errors";
import { getRole } from "../auth/members";
import { workspaceFeatures, workspaces } from "../db/schema";
import type { Db } from "../db/types";
import { isModuleEnabled, parseAvailableModules } from "./availability";
import { MODULES } from "./registry";

/** Chỉ đọc; không trả cấu hình và chưa thay đổi hiệu lực của route hay job. */
export async function readModuleStates(
  db: Db,
  input: { workspaceId: string; actorId: string; availabilityConfig?: string },
): Promise<readonly { id: string; enabled: boolean }[]> {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, input.workspaceId))
      .for("no key update");
    if (
      (await getRole(tx as unknown as Db, input.workspaceId, input.actorId)) ===
      null
    )
      throw new ForbiddenError();
    const available = parseAvailableModules(input.availabilityConfig, MODULES);
    const rows = await tx
      .select({
        id: workspaceFeatures.featureKey,
        enabled: workspaceFeatures.enabled,
      })
      .from(workspaceFeatures)
      .where(eq(workspaceFeatures.workspaceId, input.workspaceId));
    const workspaceFlags = new Map(rows.map((row) => [row.id, row.enabled]));
    return MODULES.map((entry) => ({
      id: entry.id,
      enabled: isModuleEnabled({
        id: entry.id,
        registry: MODULES,
        available,
        workspaceFlags,
      }),
    }));
  });
}
