import { and, count, desc, eq, inArray, notExists, sql } from "drizzle-orm";

import { textHashOf } from "../actions/text-hash";
import { recordAudit } from "../audit/record";
import { requireAction, UUID } from "../auth/access";
import { NotFoundError, ValidationError } from "../auth/errors";
import { getRole, type Db } from "../auth/members";
import { can } from "../auth/permissions";
import {
  decisions,
  evidenceItems,
  REPLY_SOURCE_KINDS,
  replySources,
  workspaces,
  type ReplySourceKind,
} from "../db/schema";
import type { EvidenceService } from "../evidence/service";
import {
  FeatureDisabledError,
  requireFeature,
} from "../modules/require-feature";

/** Trần để cả tập nguồn luôn vừa lời nhắc: không cắt ngầm một chính sách giữa câu. */
export const MAX_REPLY_SOURCES = 10;
export const MAX_REPLY_SOURCE_CHARS = 2000;

export type ReplySourceTarget = { type: "evidence" | "decision"; id: string };

/** Một phiên bản nguồn cụ thể; danh sách này được ghi vào bản duyệt để biết người duyệt đã dựa vào bản nào. */
export interface ReplySourceVersion {
  type: "evidence" | "decision";
  /** Id bằng chứng hoặc quyết định. */
  id: string;
  kind: ReplySourceKind;
  /** sha256 nội dung. */
  hash: string;
}

export interface ReplySource extends ReplySourceVersion {
  /** Tên cho người duyệt xem. KHÔNG đưa cho mô hình: chỉ nội dung được cho phép, tên tệp có thể là chuyện nội bộ. */
  label: string;
  /** Nội dung; null khi chưa đọc (chỉ cần phiên bản) hoặc không đọc được. */
  text: string | null;
}

/** Hình dạng thô từ SQL. Giá trị là `unknown` có chủ ý: bộ lọc phải tự kiểm, lạ thì loại. */
interface Candidate {
  type: "evidence" | "decision";
  id: string;
  audience: unknown;
  kind: unknown;
  /** Loại nguồn gốc (`document`/`message`/`github`); null khi bằng chứng gốc đã bị xoá. */
  origin: unknown;
  outdated: unknown;
  hash: string | null;
  text: string | null;
  label: string;
}

/**
 * Biểu thức con trả mọi nguồn đã được đánh dấu của MỘT workspace dưới dạng JSON. Là biểu thức chứ không phải truy vấn riêng để
 * lần đọc cuối trước khi gửi lấy nó cùng ảnh chụp với đích và tin đến. Mọi bảng đều phải cùng workspace, không tin một phía.
 */
export const replySourceCandidatesSql = (workspaceId: string) =>
  sql<Candidate[]>`(
    select coalesce(json_agg(c order by c.type, c.id), '[]'::json) from (
      select 'evidence' as type, i.id, s.audience, s.kind, i.source as origin,
        exists (
          select 1 from evidence_items n
          where n.workspace_id = i.workspace_id and n.source = i.source
            and n.external_id = i.external_id
            and (n.created_at, n.id) > (i.created_at, i.id)
        ) as outdated,
        b.sha256 as hash, null::text as text, i.external_id as label
      from reply_sources s
      join evidence_items i on i.id = s.evidence_item_id and i.workspace_id = s.workspace_id
      join evidence_blobs b on b.id = i.blob_id and b.workspace_id = s.workspace_id
      where s.workspace_id = ${workspaceId}::uuid
      union all
      select 'decision', d.id, s.audience, s.kind, e.source,
        d.status <> 'active', null, d.text, d.text
      from reply_sources s
      join decisions d on d.id = s.decision_id and d.workspace_id = s.workspace_id
      left join evidence_items e on e.id = d.source_evidence_item_id and e.workspace_id = s.workspace_id
      where s.workspace_id = ${workspaceId}::uuid
    ) c
  )`;

/**
 * Bộ lọc audience (§3.4). Chỉ cho qua thứ chứng minh được là dành cho khách; mọi giá trị thiếu hoặc lạ là nội bộ.
 * Chỉ nhận nguồn gốc `document`: tin nhắn là chuyện riêng của một khách, còn mất gốc thì không biết của ai.
 * `outdated` báo có nguồn từng được phép nay đã có bản thay thế: không dùng bản cũ, và người duyệt cần biết.
 */
export function admitForCustomer(candidates: readonly Candidate[]): {
  sources: ReplySource[];
  outdated: boolean;
} {
  const sources: ReplySource[] = [];
  let outdated = false;
  for (const c of candidates) {
    const kind = REPLY_SOURCE_KINDS.find((k) => k === c.kind);
    if (c.audience !== "customer" || !kind || c.origin !== "document") continue;
    if (c.outdated !== false) {
      outdated = true;
      continue;
    }
    const hash = c.hash ?? (c.text === null ? null : textHashOf(c.text));
    if (hash === null) continue;
    sources.push({
      type: c.type,
      id: c.id,
      kind,
      hash,
      label: c.label,
      text: c.text,
    });
  }
  return { sources, outdated };
}

export const replySourceVersions = (
  sources: readonly ReplySourceVersion[],
): ReplySourceVersion[] =>
  sources.map(({ type, id, kind, hash }) => ({ type, id, kind, hash }));

/** So từng trường: jsonb của Postgres không giữ thứ tự khoá nên không so chuỗi JSON. */
export const sameReplySourceVersions = (
  a: readonly ReplySourceVersion[],
  b: readonly ReplySourceVersion[],
) =>
  a.length === b.length &&
  a.every((x, i) => {
    const y = b[i]!;
    return (
      x.type === y.type &&
      x.id === y.id &&
      x.kind === y.kind &&
      x.hash === y.hash
    );
  });

/** Người này, ở workspace này, có được dùng nguồn ngoài hội thoại không. Không được thì coi như không có nguồn nào. */
export async function replySourcesAllowed(
  db: Db,
  input: {
    actorId: string;
    workspaceId: string;
    moduleAvailabilityConfig?: string;
  },
): Promise<boolean> {
  const role = await getRole(db, input.workspaceId, input.actorId);
  if (!can(role, "evidence.read") || !can(role, "projects.read")) return false;
  try {
    await requireFeature(db, {
      workspaceId: input.workspaceId,
      id: "core.evidence",
      availabilityConfig: input.moduleAvailabilityConfig,
    });
    return true;
  } catch (e) {
    if (e instanceof FeatureDisabledError) return false;
    throw e;
  }
}

/** Nguồn được phép nói với khách của một workspace, chưa đọc nội dung tệp. */
export async function loadReplySources(
  db: Db,
  input: {
    actorId: string;
    workspaceId: string;
    moduleAvailabilityConfig?: string;
  },
): Promise<ReturnType<typeof admitForCustomer>> {
  if (!(await replySourcesAllowed(db, input)))
    return { sources: [], outdated: false };
  const [row] = await db
    .select({ candidates: replySourceCandidatesSql(input.workspaceId) })
    .from(workspaces)
    .where(eq(workspaces.id, input.workspaceId));
  return admitForCustomer(row?.candidates ?? []);
}

/** Đọc nguyên văn một tài liệu qua dịch vụ bằng chứng (kiểm quyền, workspace và hash). */
export async function readSourceText(
  evidence: Pick<EvidenceService, "getContent">,
  input: { actorId: string; workspaceId: string; itemId: string },
): Promise<string> {
  const { content } = await evidence.getContent(input);
  return new TextDecoder("utf-8", { fatal: true })
    .decode(content)
    .normalize("NFC")
    .trim();
}

export interface ShareableDocument {
  id: string;
  title: string;
  observedAt: Date;
  /** Null: nội bộ (mặc định). */
  sharedAs: ReplySourceKind | null;
}

/** Quản lý việc cho phép một nguồn được nói với khách. Chỉ người có quyền ghi kho/dự án; mỗi lần đổi có dấu vết audit. */
export function createReplySourceService({
  db,
  evidence,
  moduleAvailabilityConfig,
}: {
  db: Db;
  evidence: Pick<EvidenceService, "getContent">;
  moduleAvailabilityConfig?: string;
}) {
  type Input = {
    actorId: string;
    workspaceId: string;
    target: ReplySourceTarget;
  };

  async function guard({ actorId, workspaceId, target }: Input) {
    await requireAction(
      db,
      actorId,
      workspaceId,
      target.type === "evidence" ? "evidence.write" : "projects.write",
    );
    await requireFeature(db, {
      workspaceId,
      id: "core.evidence",
      availabilityConfig: moduleAvailabilityConfig,
    });
    if (!UUID.test(target.id)) throw new NotFoundError();
  }

  /** Nội dung sẽ được nói với khách; ném nếu nguồn không thuộc loại được phép. */
  async function shareableText({ actorId, workspaceId, target }: Input) {
    if (target.type === "evidence") {
      const [item] = await db
        .select({ source: evidenceItems.source })
        .from(evidenceItems)
        .where(
          and(
            eq(evidenceItems.id, target.id),
            eq(evidenceItems.workspaceId, workspaceId),
          ),
        );
      if (!item) throw new NotFoundError();
      if (item.source !== "document")
        throw new ValidationError(
          "Chỉ tài liệu do quản trị viên nhập mới dùng được để trả lời khách",
        );
      try {
        return await readSourceText(evidence, {
          actorId,
          workspaceId,
          itemId: target.id,
        });
      } catch (e) {
        if (e instanceof TypeError)
          throw new ValidationError("Tài liệu không phải văn bản UTF-8");
        throw e;
      }
    }
    const [d] = await db
      .select({
        text: decisions.text,
        status: decisions.status,
        origin: evidenceItems.source,
      })
      .from(decisions)
      .leftJoin(
        evidenceItems,
        and(
          eq(evidenceItems.id, decisions.sourceEvidenceItemId),
          eq(evidenceItems.workspaceId, workspaceId),
        ),
      )
      .where(
        and(
          eq(decisions.id, target.id),
          eq(decisions.workspaceId, workspaceId),
        ),
      );
    if (!d) throw new NotFoundError();
    if (d.status !== "active")
      throw new ValidationError("Quyết định này đã bị thay thế");
    if (d.origin !== "document")
      throw new ValidationError(
        "Quyết định phải dẫn một tài liệu còn tồn tại; không dùng quyết định rút ra từ tin nhắn riêng",
      );
    return d.text;
  }

  const columnOf = (t: ReplySourceTarget) =>
    t.type === "evidence"
      ? replySources.evidenceItemId
      : replySources.decisionId;

  return {
    /** Cho phép nói nội dung này với khách. Gọi lại là lũy đẳng, hoặc đổi loại. */
    async allow(input: Input & { kind: ReplySourceKind }): Promise<void> {
      await guard(input);
      if (!REPLY_SOURCE_KINDS.includes(input.kind))
        throw new ValidationError("Loại nguồn không hợp lệ");
      const { workspaceId, actorId, target, kind } = input;
      const text = await shareableText(input);
      if (text === "" || text.length > MAX_REPLY_SOURCE_CHARS)
        throw new ValidationError(
          `Nguồn trả lời khách phải dài 1-${MAX_REPLY_SOURCE_CHARS} ký tự; hãy tách phần dành cho khách thành tài liệu riêng`,
        );
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${"reply-sources:" + workspaceId}, 0))`,
        );
        const [others] = await tx
          .select({ n: count() })
          .from(replySources)
          .where(
            and(
              eq(replySources.workspaceId, workspaceId),
              eq(replySources.audience, "customer"),
              sql`${columnOf(target)} is distinct from ${target.id}::uuid`,
            ),
          );
        if (others!.n >= MAX_REPLY_SOURCES)
          throw new ValidationError(
            `Mỗi workspace dùng tối đa ${MAX_REPLY_SOURCES} nguồn để trả lời khách; hãy bỏ bớt nguồn cũ`,
          );
        const change = {
          audience: "customer" as const,
          kind,
          updatedBy: actorId,
          updatedAt: new Date(),
        };
        await tx
          .insert(replySources)
          .values({
            ...change,
            workspaceId,
            evidenceItemId: target.type === "evidence" ? target.id : null,
            decisionId: target.type === "decision" ? target.id : null,
          })
          .onConflictDoUpdate({ target: columnOf(target), set: change });
        await recordAudit(tx, {
          workspaceId,
          actorId,
          action: "reply.source_allowed",
          targetType: target.type,
          targetId: target.id,
          reason: `kind=${kind}`,
        });
      });
    },

    /** Đưa nguồn về nội bộ. Bản duyệt đang chờ gửi dựa vào nó sẽ bị chặn ở lần kiểm cuối. */
    async withdraw(input: Input): Promise<void> {
      await guard(input);
      const { workspaceId, actorId, target } = input;
      await db.transaction(async (tx) => {
        const [row] = await tx
          .update(replySources)
          .set({
            audience: "internal",
            updatedBy: actorId,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(replySources.workspaceId, workspaceId),
              eq(columnOf(target), target.id),
            ),
          )
          .returning({ id: replySources.id });
        if (!row) throw new NotFoundError();
        await recordAudit(tx, {
          workspaceId,
          actorId,
          action: "reply.source_withdrawn",
          targetType: target.type,
          targetId: target.id,
        });
      });
    },

    /**
     * Tài liệu để quản trị viên chọn: bản mới nhất của mỗi tiêu đề, cộng mọi bản cũ còn đang được chia sẻ (để thu hồi được).
     */
    async listDocuments(input: {
      actorId: string;
      workspaceId: string;
      limit?: number;
    }): Promise<(ShareableDocument & { outdated: boolean })[]> {
      const { actorId, workspaceId } = input;
      await requireAction(db, actorId, workspaceId, "evidence.read");
      const newer = notExists(
        db
          .select({ one: sql`1` })
          .from(sql`${evidenceItems} as n`)
          .where(
            sql`n.workspace_id = ${evidenceItems.workspaceId} and n.source = ${evidenceItems.source}
              and n.external_id = ${evidenceItems.externalId}
              and (n.created_at, n.id) > (${evidenceItems.createdAt}, ${evidenceItems.id})`,
          ),
      );
      const rows = await db
        .select({
          id: evidenceItems.id,
          title: evidenceItems.externalId,
          observedAt: evidenceItems.observedAt,
          latest: sql<boolean>`${newer}`,
          audience: replySources.audience,
          kind: replySources.kind,
        })
        .from(evidenceItems)
        .leftJoin(
          replySources,
          and(
            eq(replySources.evidenceItemId, evidenceItems.id),
            eq(replySources.workspaceId, workspaceId),
          ),
        )
        .where(
          and(
            eq(evidenceItems.workspaceId, workspaceId),
            eq(evidenceItems.source, "document"),
            sql`(${replySources.audience} = 'customer' or ${newer})`,
          ),
        )
        .orderBy(
          sql`(${replySources.audience} is not distinct from 'customer') desc`,
          desc(evidenceItems.observedAt),
          desc(evidenceItems.id),
        )
        .limit(Math.min(Math.max(Math.trunc(input.limit ?? 50) || 1, 1), 100));
      return rows.map((r) => ({
        id: r.id,
        title: r.title,
        observedAt: r.observedAt,
        sharedAs: r.audience === "customer" ? r.kind : null,
        outdated: !r.latest,
      }));
    },

    /** Loại chia sẻ hiện tại của các quyết định; không có trong kết quả = nội bộ. */
    async decisionKinds(input: {
      actorId: string;
      workspaceId: string;
      decisionIds: string[];
    }): Promise<Map<string, ReplySourceKind>> {
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "projects.read",
      );
      if (input.decisionIds.length === 0) return new Map();
      const rows = await db
        .select({ id: replySources.decisionId, kind: replySources.kind })
        .from(replySources)
        .where(
          and(
            eq(replySources.workspaceId, input.workspaceId),
            eq(replySources.audience, "customer"),
            inArray(replySources.decisionId, input.decisionIds),
          ),
        );
      return new Map(rows.map((r) => [r.id!, r.kind]));
    },
  };
}

export type ReplySourceService = ReturnType<typeof createReplySourceService>;
