import { and, eq, exists, or } from "drizzle-orm";

import { UUID } from "../auth/access";
import { ForbiddenError, NotFoundError } from "../auth/errors";
import { getRole } from "../auth/members";
import { can } from "../auth/permissions";
import {
  retailRegions,
  retailRegionGrants,
  retailStoreGrants,
  retailStores,
  workspaces,
  type Role,
} from "../db/schema";
import type { Db } from "../db/types";

type ScopeInput = { workspaceId: string; actorId: string; storeId: string };
type ScopeContext<TDb> = {
  db: TDb;
  role: Role;
  store: typeof retailStores.$inferSelect;
};
type ReadContext = { role: Role; store: typeof retailStores.$inferSelect };

/**
 * Cổng nội bộ cho tác vụ DB theo cửa hàng. Mọi thay đổi gán phạm vi, thành viên và vùng của cửa hàng phải dùng
 * cùng khóa workspace; nếu không, kiểm phạm vi và thu hồi/chuyển vùng có thể cạnh tranh.
 * Nhánh đọc chỉ nhận bản ghi đã lọc. Callback quản lý chỉ dùng DB trong giao dịch; không gọi dịch vụ ngoài hoặc trả
 * tx ra ngoài. Quyền của hành động cụ thể vẫn phải được kiểm; `manage` chỉ cho owner/admin. Danh sách và đọc từng cửa hàng dùng chung bộ lọc.
 */
export function withRetailStoreScope<T>(
  db: Db,
  input: ScopeInput & { mode: "read" },
  fn: (context: ReadContext) => Promise<T>,
): Promise<T>;
export function withRetailStoreScope<T>(
  db: Db,
  input: ScopeInput & { mode: "manage" },
  fn: (context: ScopeContext<Db>) => Promise<T>,
): Promise<T>;
export async function withRetailStoreScope<T>(
  db: Db,
  input: ScopeInput & { mode: "read" | "manage" },
  fn:
    | ((context: ReadContext) => Promise<T>)
    | ((context: ScopeContext<Db>) => Promise<T>),
): Promise<T> {
  if (!UUID.test(input.workspaceId)) throw new ForbiddenError();
  return db.transaction(async (transaction) => {
    const tx = transaction as unknown as Db;
    const [workspace] = await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, input.workspaceId))
      .for("no key update");
    if (!workspace) throw new ForbiddenError();
    const role = await getRole(tx, input.workspaceId, input.actorId);
    if (!role || (input.mode !== "read" && input.mode !== "manage"))
      throw new ForbiddenError();
    if (
      !can(
        role,
        input.mode === "read" ? "retail.store_read" : "retail.scope_manage",
      )
    )
      throw new ForbiddenError();
    if (!UUID.test(input.storeId)) throw new NotFoundError();

    const [store] = await tx
      .select()
      .from(retailStores)
      .where(
        and(
          eq(retailStores.workspaceId, input.workspaceId),
          eq(retailStores.id, input.storeId),
          role === "member" ? memberStoreFilter(tx, input) : undefined,
        ),
      );
    if (!store) throw new NotFoundError();
    if (input.mode === "read") {
      return (fn as (context: ReadContext) => Promise<T>)({ role, store });
    }
    return (fn as (context: ScopeContext<Db>) => Promise<T>)({
      db: tx,
      role,
      store,
    });
  });
}

/** Áp dụng cùng điều kiện cho danh sách và từng cửa hàng của thành viên. */
export function memberStoreFilter(
  tx: Db,
  input: Pick<ScopeInput, "workspaceId" | "actorId">,
) {
  const directGrant = tx
    .select({ id: retailStoreGrants.storeId })
    .from(retailStoreGrants)
    .where(
      and(
        eq(retailStoreGrants.workspaceId, input.workspaceId),
        eq(retailStoreGrants.userId, input.actorId),
        eq(retailStoreGrants.storeId, retailStores.id),
      ),
    );
  const regionGrant = tx
    .select({ id: retailRegionGrants.regionId })
    .from(retailRegionGrants)
    .innerJoin(
      retailRegions,
      and(
        eq(retailRegions.workspaceId, retailRegionGrants.workspaceId),
        eq(retailRegions.id, retailRegionGrants.regionId),
        eq(retailRegions.active, true),
      ),
    )
    .where(
      and(
        eq(retailRegionGrants.workspaceId, input.workspaceId),
        eq(retailRegionGrants.userId, input.actorId),
        eq(retailRegionGrants.regionId, retailStores.regionId),
      ),
    );
  return and(
    eq(retailStores.active, true),
    or(exists(directGrant), exists(regionGrant)),
  );
}
