import { and, asc, count, desc, eq } from "drizzle-orm";

import { recordAudit } from "../audit/record";
import { requireAction } from "../auth/access";
import { ConflictError, NotFoundError } from "../auth/errors";
import type { Db } from "../auth/members";
import {
  MAX_RETENTION_DAYS,
  consents,
  members,
  user,
  workspaces,
  type Role,
} from "../db/schema";
import { requestRowId } from "../db/request-id";
import { ValidationError } from "../providers/types";
import { DEFAULT_INBOX_DAYS } from "../retention/service";
import { currentConsent, recordGrant, recordWithdrawal } from "./consent";
import { WORKSPACE_NAME_MAX } from "./limits";

export interface WorkspaceView {
  id: string;
  name: string;
  role: Role;
}

export interface RetentionView {
  /** Số ngày đang áp dụng (đã tính mặc định); null khi giữ vô thời hạn. */
  effectiveDays: number | null;
  /** Giá trị đã đặt; null = dùng mặc định. */
  days: number | null;
  forever: boolean;
}

const toRetention = (days: number | null, forever: boolean): RetentionView => ({
  effectiveDays: forever ? null : (days ?? DEFAULT_INBOX_DAYS),
  days,
  forever,
});

const MAX_NAME = WORKSPACE_NAME_MAX;
/** Trần số workspace mỗi người tạo: chặn lạm dụng tạo hàng loạt. */
export const MAX_WORKSPACES_PER_USER = 20;

export function createWorkspaceService({
  db,
  now = () => new Date(),
}: {
  db: Db;
  now?: () => Date;
}) {
  return {
    /** Tạo workspace và đặt người tạo làm owner trong một giao dịch: không có workspace mồ côi. */
    async create(input: {
      actorId: string;
      name: string;
      /** FE-FORM-007: cùng khoá của cùng người → trả workspace đã tạo, không tạo thêm. */
      requestId?: string;
    }): Promise<WorkspaceView> {
      if (input.actorId.trim() === "")
        throw new ValidationError("Thiếu người dùng");
      const name = input.name.normalize("NFC").trim();
      if (name === "" || name.length > MAX_NAME)
        throw new ValidationError(`Tên phải dài 1-${MAX_NAME} ký tự`);
      const id =
        input.requestId !== undefined
          ? requestRowId("workspace", input.requestId, input.actorId)
          : undefined;
      return db.transaction(async (tx) => {
        // Chèn trước khi đếm trần: lần gửi lại phải nhận kết quả cũ, và lỗi trần hoàn tác cả dòng vừa chèn.
        const [ws] = await tx
          .insert(workspaces)
          .values({ id, name })
          .onConflictDoNothing({ target: workspaces.id })
          .returning();
        if (!ws) {
          const [mine] = await tx
            .select({ id: workspaces.id, name: workspaces.name })
            .from(workspaces)
            .innerJoin(members, eq(members.workspaceId, workspaces.id))
            .where(
              and(
                eq(workspaces.id, id!),
                eq(members.userId, input.actorId),
                eq(members.role, "owner"),
              ),
            );
          if (mine?.name !== name)
            throw new ConflictError(
              "idempotency_conflict",
              "Yêu cầu này đã được dùng. Tải lại trang rồi thử lại.",
            );
          return { id: mine.id, name: mine.name, role: "owner" as const };
        }
        // AUD-CODE-101: tuần tự hoá các lượt tạo của cùng người. Đếm bằng
        // câu lệnh riêng để READ COMMITTED thấy giao dịch vừa nhả khoá.
        await tx
          .select({ id: user.id })
          .from(user)
          .where(eq(user.id, input.actorId))
          .for("no key update");
        const [{ n } = { n: 0 }] = await tx
          .select({ n: count() })
          .from(members)
          .where(eq(members.userId, input.actorId));
        if (n >= MAX_WORKSPACES_PER_USER)
          throw new ConflictError(
            "workspace_limit",
            `Mỗi người tối đa ${MAX_WORKSPACES_PER_USER} workspace`,
          );
        await tx.insert(members).values({
          workspaceId: ws!.id,
          userId: input.actorId,
          role: "owner",
        });
        return { id: ws!.id, name: ws!.name, role: "owner" as const };
      });
    },

    /** Thời hạn lưu tin của workspace (thành viên xem được để biết dữ liệu còn bao lâu). */
    async getRetention(input: {
      actorId: string;
      workspaceId: string;
    }): Promise<RetentionView> {
      await requireAction(db, input.actorId, input.workspaceId, "inbox.read");
      const [row] = await db
        .select({
          days: workspaces.inboxRetentionDays,
          forever: workspaces.retainInboxForever,
        })
        .from(workspaces)
        .where(eq(workspaces.id, input.workspaceId));
      if (!row) throw new NotFoundError();
      return toRetention(row.days, row.forever);
    },

    /**
     * Owner đặt thời hạn lưu (D-010): `days` 1..36500 hoặc null (= mặc định 365); `forever` bỏ qua `days` và không xoá
     * gì — chỉ bật khi có căn cứ pháp lý (PROJECT.md §5).
     */
    async setRetention(input: {
      actorId: string;
      workspaceId: string;
      days: number | null;
      forever: boolean;
    }): Promise<RetentionView> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "workspace.settings",
      );
      if (
        input.days !== null &&
        (!Number.isInteger(input.days) ||
          input.days < 1 ||
          input.days > MAX_RETENTION_DAYS)
      )
        throw new ValidationError(
          `Số ngày lưu phải là số nguyên 1-${MAX_RETENTION_DAYS}`,
        );
      if (typeof input.forever !== "boolean")
        throw new ValidationError("Giá trị giữ vô thời hạn không hợp lệ");
      return db.transaction(async (tx) => {
        const [row] = await tx
          .update(workspaces)
          .set({
            inboxRetentionDays: input.days,
            retainInboxForever: input.forever,
          })
          .where(eq(workspaces.id, input.workspaceId))
          .returning({
            days: workspaces.inboxRetentionDays,
            forever: workspaces.retainInboxForever,
          });
        if (!row) throw new NotFoundError();
        await recordAudit(tx as unknown as Db, {
          workspaceId: input.workspaceId,
          actorId: input.actorId,
          action: "workspace.retention_changed",
          targetType: "workspace",
          targetId: input.workspaceId,
          reason: input.forever ? "forever" : `days=${input.days ?? "default"}`,
        });
        return toRetention(row.days, row.forever);
      });
    },

    /** Cờ cho phép gửi dữ liệu tới AI đám mây (H6). Thành viên xem được để biết dữ liệu có thể rời máy hay không. */
    async getAiCloud(input: {
      actorId: string;
      workspaceId: string;
    }): Promise<{ enabled: boolean }> {
      await requireAction(db, input.actorId, input.workspaceId, "inbox.read");
      const [row] = await db
        .select({ on: workspaces.aiCloudEnabled })
        .from(workspaces)
        .where(eq(workspaces.id, input.workspaceId));
      if (!row) throw new NotFoundError();
      return { enabled: row.on };
    },

    /** Chỉ owner bật/tắt: bật nghĩa là trích đoạn tin của khách có thể được gửi ra ngoài máy chủ (cần căn cứ pháp lý). */
    async setAiCloud(input: {
      actorId: string;
      workspaceId: string;
      enabled: boolean;
    }): Promise<{ enabled: boolean }> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "workspace.settings",
      );
      if (typeof input.enabled !== "boolean")
        throw new ValidationError("Giá trị không hợp lệ");
      return db.transaction(async (tx) => {
        const [row] = await tx
          .update(workspaces)
          .set({ aiCloudEnabled: input.enabled })
          .where(eq(workspaces.id, input.workspaceId))
          .returning({ on: workspaces.aiCloudEnabled });
        if (!row) throw new NotFoundError();
        // Cùng giao dịch với cờ: bật = bản ghi đồng ý mới; tắt = bản ghi rút mới (CMP-RIGHTS-001/004). Cổng AI đòi cả hai.
        const args = {
          workspaceId: input.workspaceId,
          subjectId: input.actorId,
          purpose: "ai_cloud" as const,
          now: now(),
        };
        if (input.enabled) {
          if (
            !(
              await currentConsent(
                tx as unknown as Db,
                args.workspaceId,
                args.purpose,
              )
            ).granted
          )
            await recordGrant(tx as unknown as Db, args);
        } else await recordWithdrawal(tx as unknown as Db, args);
        await recordAudit(tx as unknown as Db, {
          workspaceId: input.workspaceId,
          actorId: input.actorId,
          action: "workspace.ai_cloud_changed",
          targetType: "workspace",
          targetId: input.workspaceId,
          reason: `enabled=${row.on}`,
        });
        return { enabled: row.on };
      });
    },

    /** Lịch sử đồng ý của một workspace (owner/admin), mới nhất trước: để người dùng xem lại mình đã đồng ý gì, khi nào. */
    async consentHistory(input: {
      actorId: string;
      workspaceId: string;
    }): Promise<
      {
        purpose: string;
        policyVersion: string;
        grantedAt: Date;
        withdrawnAt: Date | null;
        channel: string;
      }[]
    > {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "workspace.settings",
      );
      const rows = await db
        .select()
        .from(consents)
        .where(eq(consents.workspaceId, input.workspaceId))
        .orderBy(desc(consents.createdAt), desc(consents.id));
      return rows.map((r) => ({
        purpose: r.purposeId,
        policyVersion: r.policyVersion,
        grantedAt: r.grantedAt,
        withdrawnAt: r.withdrawnAt,
        channel: r.channel,
      }));
    },

    /** Chính sách gửi tin của workspace (thành viên xem được để biết vì sao một yêu cầu gửi bị chặn). */
    async getOutbound(input: {
      actorId: string;
      workspaceId: string;
    }): Promise<{ enabled: boolean; maxPerHour: number }> {
      await requireAction(db, input.actorId, input.workspaceId, "inbox.read");
      const [row] = await db
        .select({
          on: workspaces.outboundEnabled,
          max: workspaces.outboundMaxPerHour,
        })
        .from(workspaces)
        .where(eq(workspaces.id, input.workspaceId));
      if (!row) throw new NotFoundError();
      return { enabled: row.on, maxPerHour: row.max };
    },

    /**
     * Owner bật/tắt gửi tin và đặt hạn mức giờ. Bật chỉ là MỘT trong hai khoá: gửi thật còn cần cờ hệ thống `OUTBOUND_LIVE`.
     * Mặc định tắt, hạn mức 10/giờ.
     */
    async setOutbound(input: {
      actorId: string;
      workspaceId: string;
      enabled: boolean;
      maxPerHour?: number;
    }): Promise<{ enabled: boolean; maxPerHour: number }> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "workspace.settings",
      );
      if (typeof input.enabled !== "boolean")
        throw new ValidationError("Giá trị không hợp lệ");
      if (
        input.maxPerHour !== undefined &&
        (!Number.isInteger(input.maxPerHour) ||
          input.maxPerHour < 0 ||
          input.maxPerHour > 1000)
      )
        throw new ValidationError("Hạn mức giờ phải là số nguyên 0-1000");
      return db.transaction(async (tx) => {
        const [row] = await tx
          .update(workspaces)
          .set({
            outboundEnabled: input.enabled,
            ...(input.maxPerHour === undefined
              ? {}
              : { outboundMaxPerHour: input.maxPerHour }),
          })
          .where(eq(workspaces.id, input.workspaceId))
          .returning({
            on: workspaces.outboundEnabled,
            max: workspaces.outboundMaxPerHour,
          });
        if (!row) throw new NotFoundError();
        await recordAudit(tx as unknown as Db, {
          workspaceId: input.workspaceId,
          actorId: input.actorId,
          action: "workspace.outbound_changed",
          targetType: "workspace",
          targetId: input.workspaceId,
          reason: `enabled=${row.on};max=${row.max}`,
        });
        return { enabled: row.on, maxPerHour: row.max };
      });
    },

    async listForUser(userId: string): Promise<WorkspaceView[]> {
      return db
        .select({
          id: workspaces.id,
          name: workspaces.name,
          role: members.role,
        })
        .from(members)
        .innerJoin(workspaces, eq(members.workspaceId, workspaces.id))
        .where(eq(members.userId, userId))
        .orderBy(asc(workspaces.name), asc(workspaces.id));
    },
  };
}

export type WorkspaceService = ReturnType<typeof createWorkspaceService>;
