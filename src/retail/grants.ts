import { createHash } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { recordAudit } from "../audit/record";
import { UUID } from "../auth/access";
import { ForbiddenError, NotFoundError, ValidationError } from "../auth/errors";
import { getRole } from "../auth/members";
import { can } from "../auth/permissions";
import {
  retailRegionGrants,
  retailRegions,
  retailStoreGrants,
  retailStores,
  workspaces,
} from "../db/schema";
import type { Db } from "../db/types";

/** Nội bộ: route dùng qua createStoreService sau khi kiểm module. Thay đổi phạm vi, thành viên và trạng thái vùng/cửa hàng phải cùng khóa workspace. */
export async function setRetailGrant(
  db: Db,
  input: {
    workspaceId: string;
    actorId: string;
    userId: string;
    kind: "store" | "region";
    targetId: string;
    enabled: boolean;
  },
): Promise<void> {
  if (!UUID.test(input.workspaceId)) throw new ForbiddenError();
  await db.transaction(async (transaction) => {
    const tx = transaction as unknown as Db;
    const [workspace] = await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, input.workspaceId))
      .for("no key update");
    if (!workspace) throw new ForbiddenError();
    const role = await getRole(tx, input.workspaceId, input.actorId);
    if (!can(role, "retail.scope_manage")) throw new ForbiddenError();
    if (
      (input.kind !== "store" && input.kind !== "region") ||
      typeof input.enabled !== "boolean"
    )
      throw new ValidationError("Phạm vi hoặc trạng thái không hợp lệ");
    if (
      !UUID.test(input.targetId) ||
      typeof input.userId !== "string" ||
      !input.userId ||
      !(await getRole(tx, input.workspaceId, input.userId))
    )
      throw new NotFoundError();

    const target =
      input.kind === "store"
        ? await tx
            .select({ active: retailStores.active })
            .from(retailStores)
            .where(
              and(
                eq(retailStores.workspaceId, input.workspaceId),
                eq(retailStores.id, input.targetId),
              ),
            )
        : await tx
            .select({ active: retailRegions.active })
            .from(retailRegions)
            .where(
              and(
                eq(retailRegions.workspaceId, input.workspaceId),
                eq(retailRegions.id, input.targetId),
              ),
            );
    if (!target[0]) throw new NotFoundError();

    const rows =
      input.kind === "store"
        ? await tx
            .select({ id: retailStoreGrants.storeId })
            .from(retailStoreGrants)
            .where(
              and(
                eq(retailStoreGrants.workspaceId, input.workspaceId),
                eq(retailStoreGrants.userId, input.userId),
                eq(retailStoreGrants.storeId, input.targetId),
              ),
            )
        : await tx
            .select({ id: retailRegionGrants.regionId })
            .from(retailRegionGrants)
            .where(
              and(
                eq(retailRegionGrants.workspaceId, input.workspaceId),
                eq(retailRegionGrants.userId, input.userId),
                eq(retailRegionGrants.regionId, input.targetId),
              ),
            );
    if (rows.length > 0 === input.enabled) return;
    if (input.enabled && !target[0].active)
      throw new ValidationError("Phạm vi đã ngừng hoạt động");

    if (input.kind === "store") {
      if (input.enabled)
        await tx.insert(retailStoreGrants).values({
          workspaceId: input.workspaceId,
          userId: input.userId,
          storeId: input.targetId,
        });
      else
        await tx
          .delete(retailStoreGrants)
          .where(
            and(
              eq(retailStoreGrants.workspaceId, input.workspaceId),
              eq(retailStoreGrants.userId, input.userId),
              eq(retailStoreGrants.storeId, input.targetId),
            ),
          );
    } else {
      if (input.enabled)
        await tx.insert(retailRegionGrants).values({
          workspaceId: input.workspaceId,
          userId: input.userId,
          regionId: input.targetId,
        });
      else
        await tx
          .delete(retailRegionGrants)
          .where(
            and(
              eq(retailRegionGrants.workspaceId, input.workspaceId),
              eq(retailRegionGrants.userId, input.userId),
              eq(retailRegionGrants.regionId, input.targetId),
            ),
          );
    }
    await recordAudit(tx, {
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      action: input.enabled ? "retail.scope_granted" : "retail.scope_revoked",
      targetType: "user_hash",
      targetId: `sha256:${createHash("sha256").update(input.userId, "utf8").digest("hex")}`,
      reason: `${input.kind}=${input.targetId}`,
    });
  });
}
