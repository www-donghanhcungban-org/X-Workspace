// Tổ chức và thành viên. Vai trò luôn đọc lại từ cơ sở dữ liệu ở mỗi yêu cầu, không lấy từ trình duyệt.
import "server-only";
import { randomUUID } from "node:crypto";
import { ROLES, type Role } from "../resources/define.ts";
import type { Db } from "./db.ts";
import type { Actor } from "./records.ts";

export interface Member extends Actor {
  orgName: string;
}

const isRole = (value: unknown): value is Role => ROLES.includes(value as Role);

/** Chưa có màn đổi tổ chức nên tổ chức được thêm vào gần nhất là tổ chức đang làm việc. */
export async function findMember(db: Db, userId: string): Promise<Member | null> {
  const row = await db
    .selectFrom("members")
    .innerJoin("organizations", "organizations.id", "members.org_id")
    .select(["members.org_id as org_id", "members.role as role", "organizations.name as org_name"])
    .where("members.user_id", "=", userId)
    .orderBy("members.created_at", "desc")
    .orderBy("members.org_id")
    .executeTakeFirst();
  if (!row || !isRole(row.role)) return null;
  return { userId, orgId: String(row.org_id), role: row.role, orgName: String(row.org_name) };
}

/** Người tạo là chủ. Đã thuộc một tổ chức thì giữ nguyên, nên bấm hai lần không ra hai tổ chức. */
export async function createOrganization(db: Db, userId: string, name: string): Promise<void> {
  await db.transaction().execute(async (tx) => {
    await tx.selectFrom("user").select("id").where("id", "=", userId).forUpdate().executeTakeFirstOrThrow();
    const existing = await tx.selectFrom("members").select("org_id").where("user_id", "=", userId).executeTakeFirst();
    if (existing) return;
    const id = randomUUID();
    await tx.insertInto("organizations").values({ id, name }).execute();
    await tx.insertInto("members").values({ org_id: id, user_id: userId, role: "owner" }).execute();
  });
}
