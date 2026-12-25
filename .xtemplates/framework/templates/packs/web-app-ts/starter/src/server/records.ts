// Đọc và ghi cho MỌI tài nguyên. Mỗi hàm tự kiểm quyền, chạy trong ngữ cảnh tổ chức; lần ghi nào cũng để lại một dòng nhật ký.
import "server-only";
import { sql } from "kysely";
import { type Action, allows, type Resource, type Role } from "../resources/define.ts";
import { fromRow, parseValues, type Values } from "../resources/values.ts";
import { type Db, isUuid, type Row, type Tx, withOrg } from "./db.ts";

export interface Actor {
  userId: string;
  orgId: string;
  role: Role;
}
export interface StoredRecord {
  id: string;
  version: number;
  values: Values;
}
export type Outcome =
  { status: "ok" } | { status: "forbidden" | "conflict" } | { status: "invalid"; errors: Record<string, string> };

export const PAGE_SIZE = 20;

export class Forbidden extends Error {}

/** Cột `version` là integer; số ngoài khoảng do yêu cầu tự chế thì coi như bản cũ. */
const isVersion = (value: number): boolean => Number.isInteger(value) && value > 0 && value < 2 ** 31 - 1;

const may = (actor: Actor, resource: Resource, action: Action): boolean => allows(resource, action, actor.role);

const audit = (tx: Tx, actor: Actor, resource: Resource, action: string, id: string, changed: string[]): Promise<unknown> =>
  tx
    .insertInto("audit_log")
    .values({ actor_id: actor.userId, resource: resource.name, record_id: id, action, changed: JSON.stringify(changed) })
    .execute();

/** Ngày đọc ra dạng chữ: đổi sang `Date` của JavaScript có thể lệch một ngày theo múi giờ. */
const columns = (resource: Resource) =>
  Object.entries(resource.fields).map(([name, field]) =>
    field.kind === "date" ? sql<string>`${sql.ref(name)}::text`.as(name) : name,
  );

export async function listRecords(
  db: Db,
  actor: Actor,
  resource: Resource,
  query: { search?: string; page?: number } = {},
): Promise<{ records: StoredRecord[]; total: number; page: number; pages: number }> {
  if (!may(actor, resource, "read")) throw new Forbidden(resource.name);
  const term = (query.search ?? "").replaceAll("\0", "").trim().slice(0, 100);
  return withOrg(db, actor.orgId, async (tx) => {
    let base = tx.selectFrom(resource.name);
    if (term && resource.search.length > 0) {
      const pattern = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
      base = base.where((eb) => eb.or(resource.search.map((name) => eb(name, "ilike", pattern))));
    }
    const counted = await base.select(sql<string>`count(*)`.as("total")).executeTakeFirstOrThrow();
    const total = Number(counted.total);
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(Math.max(1, Math.trunc(query.page ?? 1) || 1), pages);
    const rows = (await base
      .select(["id", "version", ...columns(resource)])
      .orderBy("created_at", "desc")
      .orderBy("id")
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE)
      .execute()) as Row[];
    const records = rows.map((row) => ({
      id: String(row.id),
      version: Number(row.version),
      values: fromRow(resource, row),
    }));
    return { records, total, page, pages };
  });
}

/** Không có `target` là thêm mới. Có `target` thì chỉ ghi khi `version` còn đúng, để hai người sửa không đè nhau. */
export async function saveRecord(
  db: Db,
  actor: Actor,
  resource: Resource,
  raw: Record<string, string>,
  target?: { id: string; version: number },
): Promise<Outcome> {
  if (!may(actor, resource, "write")) return { status: "forbidden" };
  const parsed = parseValues(resource, raw);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  if (target && !(isUuid(target.id) && isVersion(target.version))) return { status: "conflict" };
  return withOrg(db, actor.orgId, async (tx) => {
    if (!target) {
      const row = await tx.insertInto(resource.name).values(parsed.values).returning("id").executeTakeFirstOrThrow();
      const filled = Object.keys(parsed.values).filter((name) => parsed.values[name] !== null);
      await audit(tx, actor, resource, "create", String(row.id), filled);
      return { status: "ok" };
    }
    const before = await tx
      .selectFrom(resource.name)
      .select(columns(resource))
      .where("id", "=", target.id)
      .where("version", "=", target.version)
      .forUpdate()
      .executeTakeFirst();
    if (!before) return { status: "conflict" };
    const old = fromRow(resource, before);
    const changed = Object.keys(parsed.values).filter((name) => parsed.values[name] !== old[name]);
    if (changed.length === 0) return { status: "ok" };
    await tx
      .updateTable(resource.name)
      .set({ ...parsed.values, version: target.version + 1, updated_at: sql`now()` })
      .where("id", "=", target.id)
      .execute();
    await audit(tx, actor, resource, "update", target.id, changed);
    return { status: "ok" };
  });
}

export async function removeRecord(db: Db, actor: Actor, resource: Resource, id: string): Promise<Outcome> {
  if (!may(actor, resource, "remove")) return { status: "forbidden" };
  if (!isUuid(id)) return { status: "conflict" };
  return withOrg(db, actor.orgId, async (tx) => {
    const row = await tx.deleteFrom(resource.name).where("id", "=", id).returning("id").executeTakeFirst();
    if (!row) return { status: "conflict" };
    await audit(tx, actor, resource, "remove", id, []);
    return { status: "ok" };
  });
}
