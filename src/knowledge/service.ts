import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  lt,
  max,
  notExists,
  or,
  sql,
} from "drizzle-orm";

import { requireAction, UUID } from "../auth/access";
import { ConflictError, NotFoundError } from "../auth/errors";
import { withWorkspaceLock, type Db } from "../auth/members";
import {
  auditEvents,
  conversations,
  decisions,
  evidenceItems,
  messages,
  nameKeyOf,
  projectAliases,
  projectLinks,
  projects,
  type DecisionStatus,
  type EvidenceSource,
  type ProjectLinkTarget,
} from "../db/schema";
import { requestRowId } from "../db/request-id";
import type { EvidenceService } from "../evidence/service";
import { ValidationError } from "../providers/types";
import {
  DECISION_TEXT_MESSAGE,
  MAX_DECISION_TEXT,
  MAX_NAME,
  nameLengthMessage,
  normalizeDecisionText,
  normalizeName,
} from "./limits";

/** Trần để một workspace không tạo dự án/bí danh vô hạn (chặn lạm dụng, giữ truy vấn gợi ý rẻ). */
export const MAX_PROJECTS_PER_WORKSPACE = 200;
export const MAX_ALIASES_PER_PROJECT = 20;

export interface ProjectView {
  id: string;
  name: string;
  aliases: { id: string; alias: string }[];
}

export interface ProjectLinkView {
  id: string;
  targetType: ProjectLinkTarget;
  conversationId: string | null;
  evidenceItemId: string | null;
  createdBy: string;
  createdAt: Date;
}

const decisionView = (r: typeof decisions.$inferSelect): DecisionView => ({
  id: r.id,
  text: r.text,
  status: r.status,
  decidedAt: r.decidedAt,
  sourceItemId: r.sourceEvidenceItemId,
  sourceLabel: r.sourceLabel,
  sourceMissing: r.sourceEvidenceItemId === null,
  supersededById: r.supersededById,
});

function cleanName(raw: string, what: string): { text: string; key: string } {
  const text = normalizeName(raw);
  if (text === "" || text.length > MAX_NAME)
    throw new ValidationError(nameLengthMessage(what));
  return { text, key: nameKeyOf(text) };
}

export interface DecisionView {
  id: string;
  text: string;
  status: DecisionStatus;
  decidedAt: Date;
  /** Bằng chứng nguồn còn tồn tại; null nếu đã bị xoá. */
  sourceItemId: string | null;
  sourceLabel: string;
  /** Nguồn đã bị xoá sau khi ghi sổ: quyết định còn nhưng không còn dẫn chứng đọc được. */
  sourceMissing: boolean;
  supersededById: string | null;
}

export interface ProjectProfile {
  id: string;
  name: string;
  aliases: string[];
  linked: { conversations: number; evidence: number };
  /** Số bằng chứng thuộc dự án (trực tiếp hoặc qua hội thoại). */
  evidenceCount: number;
  lastActivityAt: Date | null;
  /** Chỉ các quyết định đang hiệu lực, mới nhất trước, kèm nguồn. */
  activeDecisions: DecisionView[];
}

export interface UnclassifiedItem {
  id: string;
  source: EvidenceSource;
  externalId: string;
  observedAt: Date;
}

export interface Suggestion {
  /** Dự án mà nội dung nhắc tới (qua tên hoặc bí danh). */
  matches: { projectId: string; term: string }[];
  /** Khớp từ hai dự án trở lên: không đủ căn cứ để gắn, người phải chọn. */
  ambiguous: boolean;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function encodeCursor(row: { observedAt: Date; id: string }) {
  return Buffer.from(
    JSON.stringify({ t: row.observedAt.toISOString(), id: row.id }),
  ).toString("base64url");
}

function decodeCursor(cursor: string): { t: Date; id: string } {
  try {
    const raw = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    const d = new Date(raw?.t);
    if (
      typeof raw?.t !== "string" ||
      Number.isNaN(d.getTime()) ||
      typeof raw.id !== "string" ||
      !UUID.test(raw.id)
    )
      throw new Error("cursor");
    return { t: d, id: raw.id };
  } catch {
    throw new ValidationError("Cursor không hợp lệ");
  }
}

export function createKnowledgeService({
  db,
  evidence,
}: {
  db: Db;
  /** Có thì `suggest` đọc được nội dung bằng chứng. */
  evidence?: Pick<EvidenceService, "getContent">;
}) {
  /** Bằng chứng thuộc dự án: gắn trực tiếp, hoặc là bằng chứng của tin trong hội thoại đã gắn (dùng chung timeline/hồ sơ). */
  function inProjectScope(workspaceId: string, projectId: string) {
    return and(
      eq(evidenceItems.workspaceId, workspaceId),
      or(
        exists(
          db
            .select({ one: sql`1` })
            .from(projectLinks)
            .where(
              and(
                eq(projectLinks.projectId, projectId),
                eq(projectLinks.evidenceItemId, evidenceItems.id),
              ),
            ),
        ),
        exists(
          db
            .select({ one: sql`1` })
            .from(messages)
            .innerJoin(
              projectLinks,
              eq(projectLinks.conversationId, messages.conversationId),
            )
            .where(
              and(
                eq(messages.id, evidenceItems.messageId),
                eq(projectLinks.projectId, projectId),
              ),
            ),
        ),
      ),
    )!;
  }

  async function requireProject(
    workspaceId: string,
    projectId: string,
    reader = db,
  ) {
    if (!UUID.test(projectId)) throw new NotFoundError();
    const [row] = await reader
      .select()
      .from(projects)
      .where(
        and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)),
      );
    if (!row) throw new NotFoundError();
    return row;
  }

  type ProfileInput = {
    actorId: string;
    workspaceId: string;
    projectId: string;
  };
  async function loadProfile(input: ProfileInput): Promise<{
    profile: ProjectProfile;
    aliasEntries: ProjectView["aliases"];
  }> {
    await requireAction(db, input.actorId, input.workspaceId, "projects.read");
    const p = await requireProject(input.workspaceId, input.projectId);
    const aliases = await db
      .select({ id: projectAliases.id, alias: projectAliases.alias })
      .from(projectAliases)
      .where(
        and(
          eq(projectAliases.workspaceId, input.workspaceId),
          eq(projectAliases.projectId, p.id),
        ),
      )
      .orderBy(asc(projectAliases.aliasKey));
    const linkRows = await db
      .select({ type: projectLinks.targetType, n: count() })
      .from(projectLinks)
      .where(eq(projectLinks.projectId, p.id))
      .groupBy(projectLinks.targetType);
    const [stats] = await db
      .select({ n: count(), last: max(evidenceItems.observedAt) })
      .from(evidenceItems)
      .where(inProjectScope(input.workspaceId, p.id));
    const active = await db
      .select()
      .from(decisions)
      .where(and(eq(decisions.projectId, p.id), eq(decisions.status, "active")))
      .orderBy(desc(decisions.decidedAt), desc(decisions.id));
    const linked = (t: string) => linkRows.find((r) => r.type === t)?.n ?? 0;
    return {
      profile: {
        id: p.id,
        name: p.name,
        aliases: aliases.map((a) => a.alias),
        linked: {
          conversations: linked("conversation"),
          evidence: linked("evidence"),
        },
        evidenceCount: stats!.n,
        lastActivityAt: stats!.last,
        activeDecisions: active.map(decisionView),
      },
      aliasEntries: aliases,
    };
  }

  // AUD-CODE-113: từ chối trước khi chờ khoá. Trong lúc chờ, người ghi
  // có thể bị hạ quyền nên phải kiểm lại sau khi nhận khoá.
  async function withProjectWrite<T>(
    { actorId, workspaceId }: { actorId: string; workspaceId: string },
    write: (tx: Db) => Promise<T>,
  ) {
    await requireAction(db, actorId, workspaceId, "projects.write");
    return withWorkspaceLock(db, workspaceId, async (tx) => {
      await requireAction(tx, actorId, workspaceId, "projects.write");
      return write(tx);
    });
  }

  return {
    async createProject(input: {
      requestId?: string;
      actorId: string;
      workspaceId: string;
      name: string;
    }): Promise<{ id: string; name: string }> {
      return withProjectWrite(input, async (tx) => {
        const { text, key } = cleanName(input.name, "Tên dự án");
        const id =
          input.requestId === undefined
            ? undefined
            : requestRowId(
                "project",
                input.requestId,
                input.actorId,
                input.workspaceId.toLowerCase(),
              );
        // Đọc dự án trước dấu xoá. Nếu giao dịch xoá đã lấy mất hàng,
        // lượt đọc kế tiếp thấy dấu xoá được ghi cùng giao dịch đó.
        const existing = await tx
          .select({ id: projects.id, name: projects.name })
          .from(projects)
          .where(eq(projects.workspaceId, input.workspaceId));
        // ID tái lập từ khoá không được dùng lại sau khi chủ workspace xoá dự án.
        if (id) {
          const [erased] = await tx
            .select({ id: auditEvents.id })
            .from(auditEvents)
            .where(
              and(
                eq(auditEvents.workspaceId, input.workspaceId),
                eq(auditEvents.action, "data.erased"),
                eq(auditEvents.outcome, "success"),
                eq(auditEvents.targetType, "project"),
                eq(sql`lower(${auditEvents.targetId})`, id),
              ),
            )
            .limit(1);
          if (erased)
            throw new ConflictError(
              "project_erased",
              "Dự án của yêu cầu này đã bị xoá.",
            );
        }
        const previous = existing.find((row) => row.id === id);
        if (previous) {
          if (previous.name !== text)
            throw new ConflictError(
              "idempotency_conflict",
              "Khoá yêu cầu đã dùng cho tên dự án khác.",
            );
          return previous;
        }
        if (existing.length >= MAX_PROJECTS_PER_WORKSPACE)
          throw new ConflictError(
            "project_limit",
            `Mỗi workspace tối đa ${MAX_PROJECTS_PER_WORKSPACE} dự án`,
          );
        // Tên không được trùng bí danh của dự án khác: một cách gọi chỉ trỏ một dự án.
        const [alias] = await tx
          .select({ id: projectAliases.id })
          .from(projectAliases)
          .where(
            and(
              eq(projectAliases.workspaceId, input.workspaceId),
              eq(projectAliases.aliasKey, key),
            ),
          );
        if (alias)
          throw new ConflictError(
            "name_taken",
            "Tên trùng với bí danh của một dự án khác",
          );
        const [row] = await tx
          .insert(projects)
          .values({
            id,
            workspaceId: input.workspaceId,
            name: text,
            nameKey: key,
          })
          .onConflictDoNothing({
            target: [projects.workspaceId, projects.nameKey],
          })
          .returning({ id: projects.id, name: projects.name });
        if (!row)
          throw new ConflictError("name_taken", "Đã có dự án trùng tên");
        return row;
      });
    },

    async list(input: {
      actorId: string;
      workspaceId: string;
    }): Promise<ProjectView[]> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "projects.read",
      );
      const ps = await db
        .select({ id: projects.id, name: projects.name })
        .from(projects)
        .where(eq(projects.workspaceId, input.workspaceId))
        .orderBy(asc(projects.nameKey), asc(projects.id));
      const as = await db
        .select({
          id: projectAliases.id,
          projectId: projectAliases.projectId,
          alias: projectAliases.alias,
        })
        .from(projectAliases)
        .where(eq(projectAliases.workspaceId, input.workspaceId))
        .orderBy(asc(projectAliases.aliasKey));
      return ps.map((p) => ({
        ...p,
        aliases: as
          .filter((a) => a.projectId === p.id)
          .map((a) => ({ id: a.id, alias: a.alias })),
      }));
    },

    async addAlias(input: {
      actorId: string;
      workspaceId: string;
      projectId: string;
      alias: string;
    }): Promise<{ id: string; alias: string }> {
      return withProjectWrite(input, async (tx) => {
        const { text, key } = cleanName(input.alias, "Bí danh");
        await requireProject(input.workspaceId, input.projectId, tx);
        const mine = await tx
          .select({ id: projectAliases.id })
          .from(projectAliases)
          .where(eq(projectAliases.projectId, input.projectId));
        if (mine.length >= MAX_ALIASES_PER_PROJECT)
          throw new ConflictError(
            "alias_limit",
            `Mỗi dự án tối đa ${MAX_ALIASES_PER_PROJECT} bí danh`,
          );
        // Không trùng tên của BẤT KỲ dự án nào (kể cả chính nó: bí danh giống tên là thừa).
        const [clash] = await tx
          .select({ id: projects.id })
          .from(projects)
          .where(
            and(
              eq(projects.workspaceId, input.workspaceId),
              eq(projects.nameKey, key),
            ),
          );
        if (clash)
          throw new ConflictError(
            "alias_taken",
            "Bí danh trùng với tên một dự án",
          );
        const [row] = await tx
          .insert(projectAliases)
          .values({
            workspaceId: input.workspaceId,
            projectId: input.projectId,
            alias: text,
            aliasKey: key,
          })
          .onConflictDoNothing({
            target: [projectAliases.workspaceId, projectAliases.aliasKey],
          })
          .returning({ id: projectAliases.id, alias: projectAliases.alias });
        if (!row)
          throw new ConflictError("alias_taken", "Bí danh đã được dùng");
        return row;
      });
    },

    async removeAlias(input: {
      actorId: string;
      workspaceId: string;
      aliasId: string;
    }): Promise<void> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "projects.write",
      );
      if (!UUID.test(input.aliasId)) throw new NotFoundError();
      const rows = await db
        .delete(projectAliases)
        .where(
          and(
            eq(projectAliases.id, input.aliasId),
            eq(projectAliases.workspaceId, input.workspaceId),
          ),
        )
        .returning({ id: projectAliases.id });
      if (rows.length === 0) throw new NotFoundError();
    },

    /**
     * Hộp chờ phân loại: bằng chứng chưa gắn dự án nào — cả trực tiếp lẫn, với tin nhắn, qua hội thoại của nó. Mới nhất
     * trước; phân trang keyset (observedAt, id) nên không sót/lặp khi trùng thời điểm.
     */
    async inbox(input: {
      actorId: string;
      workspaceId: string;
      limit?: number;
      cursor?: string;
    }): Promise<{ items: UnclassifiedItem[]; nextCursor: string | null }> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "projects.read",
      );
      const limit = Math.min(
        Math.max(Math.trunc(input.limit ?? 50) || 1, 1),
        100,
      );
      const conds = [
        eq(evidenceItems.workspaceId, input.workspaceId),
        notExists(
          db
            .select({ one: sql`1` })
            .from(projectLinks)
            .where(eq(projectLinks.evidenceItemId, evidenceItems.id)),
        ),
        notExists(
          db
            .select({ one: sql`1` })
            .from(messages)
            .innerJoin(
              projectLinks,
              eq(projectLinks.conversationId, messages.conversationId),
            )
            .where(eq(messages.id, evidenceItems.messageId)),
        ),
      ];
      if (input.cursor !== undefined) {
        const c = decodeCursor(input.cursor);
        conds.push(
          or(
            lt(evidenceItems.observedAt, c.t),
            and(eq(evidenceItems.observedAt, c.t), lt(evidenceItems.id, c.id)),
          )!,
        );
      }
      const rows = await db
        .select({
          id: evidenceItems.id,
          source: evidenceItems.source,
          externalId: evidenceItems.externalId,
          observedAt: evidenceItems.observedAt,
        })
        .from(evidenceItems)
        .where(and(...conds))
        .orderBy(desc(evidenceItems.observedAt), desc(evidenceItems.id))
        .limit(limit + 1);
      const page = rows.slice(0, limit);
      return {
        items: page,
        nextCursor:
          rows.length > limit ? encodeCursor(page[page.length - 1]!) : null,
      };
    },

    /**
     * Gợi ý dự án cho một bằng chứng theo tên/bí danh xuất hiện nguyên từ trong nội dung (không phân biệt hoa thường).
     * Chỉ đề xuất — không tự gắn. Nội dung là dữ liệu: chỉ dùng để so khớp, không thực thi gì.
     */
    async suggest(input: {
      actorId: string;
      workspaceId: string;
      evidenceItemId: string;
    }): Promise<Suggestion> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "projects.read",
      );
      if (!evidence) throw new Error("Thiếu dịch vụ bằng chứng");
      const { content } = await evidence.getContent({
        actorId: input.actorId,
        workspaceId: input.workspaceId,
        itemId: input.evidenceItemId,
      });
      const text = new TextDecoder().decode(content).normalize("NFC");
      const names = await db
        .select({ projectId: projects.id, term: projects.name })
        .from(projects)
        .where(eq(projects.workspaceId, input.workspaceId));
      const aliases = await db
        .select({
          projectId: projectAliases.projectId,
          term: projectAliases.alias,
        })
        .from(projectAliases)
        .where(eq(projectAliases.workspaceId, input.workspaceId));
      const matches: Suggestion["matches"] = [];
      for (const { projectId, term } of [...names, ...aliases]) {
        const re = new RegExp(
          `(?<![\\p{L}\\p{N}])${escapeRe(term)}(?![\\p{L}\\p{N}])`,
          "iu",
        );
        if (re.test(text)) matches.push({ projectId, term });
      }
      const distinct = new Set(matches.map((m) => m.projectId));
      return { matches, ambiguous: distinct.size > 1 };
    },

    /**
     * Dòng thời gian của dự án: bằng chứng gắn trực tiếp, và bằng chứng của tin nhắn thuộc hội thoại đã gắn. Mỗi mục một
     * lần dù gắn cả hai cách; mới nhất trước theo thời điểm ở nguồn; phân trang keyset. Không trả nội dung (đọc qua
     * dịch vụ bằng chứng để luôn kiểm hash).
     */
    async timeline(input: {
      actorId: string;
      workspaceId: string;
      projectId: string;
      limit?: number;
      cursor?: string;
    }): Promise<{ items: UnclassifiedItem[]; nextCursor: string | null }> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "projects.read",
      );
      await requireProject(input.workspaceId, input.projectId);
      const limit = Math.min(
        Math.max(Math.trunc(input.limit ?? 50) || 1, 1),
        100,
      );
      const conds = [inProjectScope(input.workspaceId, input.projectId)];
      if (input.cursor !== undefined) {
        const c = decodeCursor(input.cursor);
        conds.push(
          or(
            lt(evidenceItems.observedAt, c.t),
            and(eq(evidenceItems.observedAt, c.t), lt(evidenceItems.id, c.id)),
          )!,
        );
      }
      const rows = await db
        .select({
          id: evidenceItems.id,
          source: evidenceItems.source,
          externalId: evidenceItems.externalId,
          observedAt: evidenceItems.observedAt,
        })
        .from(evidenceItems)
        .where(and(...conds))
        .orderBy(desc(evidenceItems.observedAt), desc(evidenceItems.id))
        .limit(limit + 1);
      const page = rows.slice(0, limit);
      return {
        items: page,
        nextCursor:
          rows.length > limit ? encodeCursor(page[page.length - 1]!) : null,
      };
    },

    /**
     * Ghi một quyết định của dự án, BẮT BUỘC dẫn một bằng chứng của cùng workspace làm nguồn. `supersedesId` thay một quyết
     * định đang hiệu lực của cùng dự án (cái cũ thành `superseded`). Một giao dịch.
     */
    async recordDecision(input: {
      actorId: string;
      workspaceId: string;
      projectId: string;
      text: string;
      sourceEvidenceItemId: string;
      decidedAt?: Date;
      supersedesId?: string;
      /** FE-FORM-007: cùng khoá trong cùng dự án → trả quyết định đã ghi, không ghi thêm. */
      requestId?: string;
    }): Promise<DecisionView> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "projects.write",
      );
      const text = normalizeDecisionText(input.text);
      if (text === "" || text.length > MAX_DECISION_TEXT)
        throw new ValidationError(DECISION_TEXT_MESSAGE);
      if (input.decidedAt && Number.isNaN(input.decidedAt.getTime()))
        throw new ValidationError("Thời điểm quyết định không hợp lệ");
      await requireProject(input.workspaceId, input.projectId);
      if (!UUID.test(input.sourceEvidenceItemId)) throw new NotFoundError();
      const [source] = await db
        .select({
          id: evidenceItems.id,
          externalId: evidenceItems.externalId,
          observedAt: evidenceItems.observedAt,
        })
        .from(evidenceItems)
        .where(
          and(
            eq(evidenceItems.id, input.sourceEvidenceItemId),
            eq(evidenceItems.workspaceId, input.workspaceId),
          ),
        );
      if (!source) throw new NotFoundError();
      if (input.supersedesId !== undefined && !UUID.test(input.supersedesId))
        throw new NotFoundError();
      const id =
        input.requestId !== undefined
          ? requestRowId(
              "decision",
              input.requestId,
              input.actorId,
              input.workspaceId,
              input.projectId,
            )
          : undefined;
      // ID suy được từ phía máy khách: chặn lệnh thay chính quyết định sắp ghi.
      if (id && input.supersedesId?.toLowerCase() === id)
        throw new NotFoundError();
      return db.transaction(async (tx) => {
        // Chèn trước khi xét quyết định bị thay: lần gửi lại phải nhận kết quả cũ; lỗi phía sau hoàn tác dòng này.
        const [row] = await tx
          .insert(decisions)
          .values({
            id,
            workspaceId: input.workspaceId,
            projectId: input.projectId,
            text,
            decidedAt: input.decidedAt ?? source.observedAt,
            sourceEvidenceItemId: source.id,
            sourceLabel: source.externalId,
            createdBy: input.actorId,
          })
          .onConflictDoNothing({ target: decisions.id })
          .returning();
        if (!row) {
          const [done] = await tx
            .select()
            .from(decisions)
            .where(eq(decisions.id, id!));
          const [replaced] = await tx
            .select({ id: decisions.id })
            .from(decisions)
            .where(
              and(
                eq(decisions.supersededById, id!),
                eq(decisions.projectId, input.projectId),
                eq(decisions.workspaceId, input.workspaceId),
              ),
            );
          // `decidedAt` chỉ so khi lần gửi lại có nêu: vắng nghĩa là lấy theo bằng chứng.
          if (
            done?.text !== text ||
            done.sourceEvidenceItemId !== source.id ||
            (input.decidedAt &&
              done.decidedAt.getTime() !== input.decidedAt.getTime()) ||
            replaced?.id !== input.supersedesId?.toLowerCase()
          )
            throw new ConflictError(
              "idempotency_conflict",
              "Yêu cầu này đã được dùng. Tải lại trang rồi thử lại.",
            );
          return decisionView(done);
        }
        if (input.supersedesId !== undefined) {
          const [old] = await tx
            .select({ id: decisions.id, status: decisions.status })
            .from(decisions)
            .where(
              and(
                eq(decisions.id, input.supersedesId),
                eq(decisions.projectId, input.projectId),
                eq(decisions.workspaceId, input.workspaceId),
              ),
            );
          if (!old) throw new NotFoundError();
          if (old.status !== "active")
            throw new ConflictError(
              "decision_not_active",
              "Quyết định này đã bị thay thế",
            );
          // Điều kiện status = active: hai người thay cùng lúc thì chỉ một người thắng, người kia nhận xung đột.
          const upd = await tx
            .update(decisions)
            .set({ status: "superseded", supersededById: row.id })
            .where(
              and(
                eq(decisions.id, input.supersedesId),
                eq(decisions.status, "active"),
              ),
            )
            .returning({ id: decisions.id });
          if (upd.length === 0)
            throw new ConflictError(
              "decision_not_active",
              "Quyết định này đã bị thay thế",
            );
        }
        return decisionView(row);
      });
    },

    async listDecisions(input: {
      actorId: string;
      workspaceId: string;
      projectId: string;
      /** Gồm cả quyết định đã bị thay thế (mặc định chỉ đang hiệu lực). */
      includeSuperseded?: boolean;
    }): Promise<DecisionView[]> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "projects.read",
      );
      await requireProject(input.workspaceId, input.projectId);
      const rows = await db
        .select()
        .from(decisions)
        .where(
          and(
            eq(decisions.projectId, input.projectId),
            eq(decisions.workspaceId, input.workspaceId),
            input.includeSuperseded
              ? undefined
              : eq(decisions.status, "active"),
          ),
        )
        .orderBy(desc(decisions.decidedAt), desc(decisions.id));
      return rows.map(decisionView);
    },

    /** Hồ sơ dự án dựng bằng mã từ dữ liệu có nguồn (không dùng AI). Giữ nguyên hợp đồng tên bí danh. */
    async profile(input: ProfileInput): Promise<ProjectProfile> {
      return (await loadProfile(input)).profile;
    },

    /** Trang chi tiết cần ID để gỡ bí danh: dùng chung một lượt đọc đã kiểm quyền. */
    async profileWithAliasEntries(
      input: ProfileInput,
    ): Promise<ProjectProfile & { aliasEntries: ProjectView["aliases"] }> {
      const { profile, aliasEntries } = await loadProfile(input);
      return { ...profile, aliasEntries };
    },

    /** Gắn một hội thoại hoặc một bằng chứng vào dự án (cùng workspace). Gắn lại là lũy đẳng. */
    async link(input: {
      actorId: string;
      workspaceId: string;
      projectId: string;
      target:
        | { type: "conversation"; conversationId: string }
        | { type: "evidence"; evidenceItemId: string };
    }): Promise<{ id: string; created: boolean }> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "projects.write",
      );
      await requireProject(input.workspaceId, input.projectId);
      const t = input.target;
      const targetId =
        t.type === "conversation" ? t.conversationId : t.evidenceItemId;
      if (!UUID.test(targetId)) throw new NotFoundError();
      // Đích phải thuộc đúng workspace: sai workspace và không tồn tại đều là NotFound.
      const [found] =
        t.type === "conversation"
          ? await db
              .select({ id: conversations.id })
              .from(conversations)
              .where(
                and(
                  eq(conversations.id, targetId),
                  eq(conversations.workspaceId, input.workspaceId),
                ),
              )
          : await db
              .select({ id: evidenceItems.id })
              .from(evidenceItems)
              .where(
                and(
                  eq(evidenceItems.id, targetId),
                  eq(evidenceItems.workspaceId, input.workspaceId),
                ),
              );
      if (!found) throw new NotFoundError();
      const values = {
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        targetType: t.type,
        conversationId: t.type === "conversation" ? targetId : null,
        evidenceItemId: t.type === "evidence" ? targetId : null,
        createdBy: input.actorId,
      };
      const inserted = await db
        .insert(projectLinks)
        .values(values)
        .onConflictDoNothing()
        .returning({ id: projectLinks.id });
      if (inserted[0]) return { id: inserted[0].id, created: true };
      const [dup] = await db
        .select({ id: projectLinks.id })
        .from(projectLinks)
        .where(
          and(
            eq(projectLinks.projectId, input.projectId),
            t.type === "conversation"
              ? eq(projectLinks.conversationId, targetId)
              : eq(projectLinks.evidenceItemId, targetId),
          ),
        );
      return { id: dup!.id, created: false };
    },

    /** Gỡ liên kết; nguồn (hội thoại, bằng chứng) không bị xoá. */
    async unlink(input: {
      actorId: string;
      workspaceId: string;
      linkId: string;
    }): Promise<void> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "projects.write",
      );
      if (!UUID.test(input.linkId)) throw new NotFoundError();
      const rows = await db
        .delete(projectLinks)
        .where(
          and(
            eq(projectLinks.id, input.linkId),
            eq(projectLinks.workspaceId, input.workspaceId),
          ),
        )
        .returning({ id: projectLinks.id });
      if (rows.length === 0) throw new NotFoundError();
    },

    async listLinks(input: {
      actorId: string;
      workspaceId: string;
      projectId: string;
    }): Promise<ProjectLinkView[]> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "projects.read",
      );
      await requireProject(input.workspaceId, input.projectId);
      return db
        .select({
          id: projectLinks.id,
          targetType: projectLinks.targetType,
          conversationId: projectLinks.conversationId,
          evidenceItemId: projectLinks.evidenceItemId,
          createdBy: projectLinks.createdBy,
          createdAt: projectLinks.createdAt,
        })
        .from(projectLinks)
        .where(
          and(
            eq(projectLinks.projectId, input.projectId),
            eq(projectLinks.workspaceId, input.workspaceId),
          ),
        )
        .orderBy(asc(projectLinks.createdAt), asc(projectLinks.id));
    },
  };
}

export type KnowledgeService = ReturnType<typeof createKnowledgeService>;
