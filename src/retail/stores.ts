import { and, asc, eq, gt } from "drizzle-orm";

import { recordAudit } from "../audit/record";
import { UUID } from "../auth/access";
import { ForbiddenError, NotFoundError, ValidationError } from "../auth/errors";
import { getRole } from "../auth/members";
import { can } from "../auth/permissions";
import { user } from "../db/auth-schema";
import {
  members,
  retailStores,
  retailStoreGrants,
  workspaces,
} from "../db/schema";
import { requestRowId } from "../db/request-id";
import type { Db } from "../db/types";
import { requireFeature } from "../modules/require-feature";
import { setRetailGrant } from "./grants";
import { memberStoreFilter } from "./scope";
import { storeSchema } from "./store-schema";

type Actor = { workspaceId: string; actorId: string };
const SIZE = 25;

// D-170. Khóa cùng dòng với thao tác gỡ thành viên, thay đổi module và nhập CSV.
async function authorize(tx: Db, actor: Actor, manage: boolean) {
  const { workspaceId, actorId } = actor;
  if (!UUID.test(workspaceId)) throw new ForbiddenError();
  const [ws] = await tx
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .for("no key update");
  if (!ws) throw new ForbiddenError();
  const role = await getRole(tx, workspaceId, actorId);
  if (!role || !can(role, manage ? "retail.scope_manage" : "retail.store_read"))
    throw new ForbiddenError();
  await requireFeature(tx, { workspaceId, id: "retail.stores" });
  return role;
}

export function createStoreService(db: Db) {
  return {
    async create(actor: Actor & { requestId?: string }, data: unknown) {
      return db.transaction(async (transaction) => {
        const tx = transaction as unknown as Db;
        await authorize(tx, actor, true);
        const parsed = storeSchema.safeParse(data);
        if (!parsed.success)
          throw new ValidationError("Kiểm tra lại mã và tên cửa hàng.");
        const id =
          actor.requestId === undefined
            ? undefined
            : requestRowId(
                "retail.store",
                actor.requestId,
                actor.workspaceId.toLowerCase(),
                actor.actorId,
              );
        if (id) {
          const [prior] = await tx
            .select({ code: retailStores.code, name: retailStores.name })
            .from(retailStores)
            .where(
              and(
                eq(retailStores.workspaceId, actor.workspaceId),
                eq(retailStores.id, id),
              ),
            );
          if (prior) {
            if (
              prior.code !== parsed.data.code ||
              prior.name !== parsed.data.name
            )
              throw new ValidationError(
                "Yêu cầu đã được dùng cho thông tin cửa hàng khác.",
              );
            return { id, code: prior.code };
          }
        }
        const [store] = await tx
          .insert(retailStores)
          .values({ id, ...parsed.data, workspaceId: actor.workspaceId })
          .onConflictDoNothing({
            target: [retailStores.workspaceId, retailStores.code],
          })
          .returning({ id: retailStores.id, code: retailStores.code });
        if (!store)
          throw new ValidationError(
            "Mã cửa hàng đã được dùng trong workspace này.",
          );
        await recordAudit(tx, {
          workspaceId: actor.workspaceId,
          actorId: actor.actorId,
          action: "retail.store_created",
          targetType: "retail_store",
          targetId: store.id,
        });
        return store;
      });
    },
    async list(actor: Actor, after?: string) {
      return db.transaction(async (transaction) => {
        const tx = transaction as unknown as Db;
        const role = await authorize(tx, actor, false);
        if (after !== undefined && !UUID.test(after)) throw new NotFoundError();
        const rows = await tx
          .select({
            id: retailStores.id,
            name: retailStores.name,
            code: retailStores.code,
            active: retailStores.active,
          })
          .from(retailStores)
          .where(
            and(
              eq(retailStores.workspaceId, actor.workspaceId),
              after ? gt(retailStores.id, after) : undefined,
              role === "member" ? memberStoreFilter(tx, actor) : undefined,
            ),
          )
          .orderBy(asc(retailStores.id))
          .limit(SIZE + 1);
        return {
          stores: rows.slice(0, SIZE),
          next: rows.length > SIZE ? rows[SIZE - 1]!.id : null,
          manage: can(role, "retail.scope_manage"),
        };
      });
    },
    async access(actor: Actor, storeId: string, after?: string) {
      return db.transaction(async (transaction) => {
        const tx = transaction as unknown as Db;
        await authorize(tx, actor, true);
        if (
          !UUID.test(storeId) ||
          (after !== undefined && (!after || after.length > 512))
        )
          throw new NotFoundError();
        const [store] = await tx
          .select({
            name: retailStores.name,
            code: retailStores.code,
            active: retailStores.active,
          })
          .from(retailStores)
          .where(
            and(
              eq(retailStores.workspaceId, actor.workspaceId),
              eq(retailStores.id, storeId),
            ),
          );
        if (!store) throw new NotFoundError();
        const rows = await tx
          .select({
            id: user.id,
            name: user.name,
            email: user.email,
            grant: retailStoreGrants.storeId,
          })
          .from(members)
          .innerJoin(user, eq(user.id, members.userId))
          .leftJoin(
            retailStoreGrants,
            and(
              eq(retailStoreGrants.workspaceId, members.workspaceId),
              eq(retailStoreGrants.userId, members.userId),
              eq(retailStoreGrants.storeId, storeId),
            ),
          )
          .where(
            and(
              eq(members.workspaceId, actor.workspaceId),
              eq(members.role, "member"),
              after ? gt(members.userId, after) : undefined,
            ),
          )
          .orderBy(asc(members.userId))
          .limit(SIZE + 1);
        return {
          store,
          people: rows.slice(0, SIZE),
          next: rows.length > SIZE ? rows[SIZE - 1]!.id : null,
        };
      });
    },
    async grant(
      actor: Actor,
      storeId: string,
      userId: string,
      enabled: boolean,
    ) {
      return db.transaction(async (transaction) => {
        const tx = transaction as unknown as Db;
        await authorize(tx, actor, true);
        if (
          typeof userId !== "string" ||
          typeof storeId !== "string" ||
          (await getRole(tx, actor.workspaceId, userId)) !== "member"
        )
          throw new NotFoundError();
        await setRetailGrant(tx, {
          workspaceId: actor.workspaceId,
          actorId: actor.actorId,
          kind: "store",
          targetId: storeId,
          userId,
          enabled,
        });
      });
    },
  };
}
