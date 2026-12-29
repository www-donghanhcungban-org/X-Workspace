import { and, asc, eq, gt } from "drizzle-orm";

import {
  evidenceBlobs,
  evidenceItems,
  searchDocuments,
  workspaces,
} from "../db/schema";
import type { Db } from "../db/types";
import type { BlobStore } from "../evidence/blob-store";
import { parseAvailableModules } from "../modules/availability";
import { MODULES } from "../modules/registry";
import {
  FeatureDisabledError,
  requireFeature,
} from "../modules/require-feature";
import { fold } from "./fold";

const BATCH = 500;

export interface RebuildResult {
  indexed: number;
  /** Có dòng evidence_items nhưng blob không đọc được (đĩa hỏng/dọn sai) — không chặn phần còn lại. */
  missingBlobs: number;
}

/**
 * Tái dựng `search_documents` từ nguồn sự thật — `evidence_items` nối kho blob (DB-SEARCH-001). Đọc theo lô,
 * cập nhật từng mục mà không xoá chỉ mục đang dùng; lũy đẳng, chạy lại an toàn. Dùng khi chỉ mục lệch (migration lùi, sự cố,
 * đổi thuật toán `fold`).
 */
export async function rebuildSearchIndex(
  db: Db,
  store: BlobStore,
  availabilityConfig?: string,
): Promise<RebuildResult> {
  // Không xoá chỉ mục nếu không thể dựng đủ. Kiểm cấu hình ngay cả khi DB không có workspace.
  parseAvailableModules(availabilityConfig, MODULES);
  const checkWorkspace = async (workspaceId: string) => {
    try {
      await requireFeature(db, {
        workspaceId,
        id: "core.search",
        availabilityConfig,
      });
      await requireFeature(db, {
        workspaceId,
        id: "core.evidence",
        availabilityConfig,
      });
      return true;
    } catch (error) {
      // requireFeature cũng từ chối khi cả workspace vừa bị xoá.
      // Chỉ bỏ qua nếu đã xác minh nguồn biến mất, không bỏ qua module bị tắt.
      if (!(error instanceof FeatureDisabledError)) throw error;
      const [workspace] = await db
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId));
      if (workspace) throw error;
      return false;
    }
  };
  const existing = await db.select({ id: workspaces.id }).from(workspaces);
  for (const workspace of existing) await checkWorkspace(workspace.id);
  let indexed = 0;
  let missingBlobs = 0;
  let cursor: string | undefined;
  for (;;) {
    const rows = await db
      .select({
        id: evidenceItems.id,
        blobId: evidenceItems.blobId,
        workspaceId: evidenceItems.workspaceId,
        sha256: evidenceBlobs.sha256,
      })
      .from(evidenceItems)
      .innerJoin(evidenceBlobs, eq(evidenceItems.blobId, evidenceBlobs.id))
      .where(cursor ? gt(evidenceItems.id, cursor) : undefined)
      .orderBy(asc(evidenceItems.id))
      .limit(BATCH);
    if (rows.length === 0) break;
    for (const r of rows) {
      // Đọc cờ lại trước khi chạm kho; khi cho phép tắt cần giải quyết cạnh tranh đầy đủ.
      if (!(await checkWorkspace(r.workspaceId))) continue;
      const raw = await store.get(r.sha256);
      const textFolded =
        raw === null ? null : fold(new TextDecoder().decode(raw));
      // Không giữ khoá trong lúc đọc tệp. Khoá lại đúng nguồn trước khi ghi:
      // nếu xoá thắng thì bỏ qua, nếu ghi thắng thì FK xoá theo bằng chứng.
      const result = await db.transaction(async (tx) => {
        // DELETE workspace đi từ cha tới con. Lấy khoá FK của workspace
        // trước bằng chứng để INSERT chỉ mục không chờ ngược lại thao tác xoá.
        const [parent] = await tx
          .select({ id: workspaces.id })
          .from(workspaces)
          .where(eq(workspaces.id, r.workspaceId))
          .for("key share");
        if (!parent) return "removed";
        const [live] = await tx
          .select({ id: evidenceItems.id })
          .from(evidenceItems)
          .where(
            and(
              eq(evidenceItems.id, r.id),
              eq(evidenceItems.workspaceId, r.workspaceId),
              eq(evidenceItems.blobId, r.blobId),
            ),
          )
          .for("share");
        if (!live) return "removed";
        if (textFolded === null) {
          await tx
            .delete(searchDocuments)
            .where(eq(searchDocuments.evidenceItemId, r.id));
          return "missing";
        }
        const values = { workspaceId: r.workspaceId, textFolded };
        await tx
          .insert(searchDocuments)
          .values({ ...values, evidenceItemId: r.id })
          .onConflictDoUpdate({
            target: searchDocuments.evidenceItemId,
            set: values,
          });
        return "indexed";
      });
      if (result === "indexed") indexed++;
      if (result === "missing") missingBlobs++;
    }
    cursor = rows[rows.length - 1]!.id;
    if (rows.length < BATCH) break;
  }
  return { indexed, missingBlobs };
}
