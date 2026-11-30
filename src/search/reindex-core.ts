import { asc, eq, gt } from "drizzle-orm";

import { evidenceBlobs, evidenceItems, searchDocuments } from "../db/schema";
import type { Db } from "../db/types";
import type { BlobStore } from "../evidence/blob-store";
import { fold } from "./fold";

const BATCH = 500;

export interface RebuildResult {
  indexed: number;
  /** Có dòng evidence_items nhưng blob không đọc được (đĩa hỏng/dọn sai) — không chặn phần còn lại. */
  missingBlobs: number;
}

/**
 * Tái dựng `search_documents` từ nguồn sự thật — `evidence_items` nối kho blob (DB-SEARCH-001). Xoá sạch rồi
 * dựng lại theo lô (không tăng dần); lũy đẳng, chạy lại an toàn. Dùng khi chỉ mục lệch (migration lùi, sự cố,
 * đổi thuật toán `fold`).
 */
export async function rebuildSearchIndex(
  db: Db,
  store: BlobStore,
): Promise<RebuildResult> {
  await db.delete(searchDocuments);
  let indexed = 0;
  let missingBlobs = 0;
  let cursor: string | undefined;
  for (;;) {
    const rows = await db
      .select({
        id: evidenceItems.id,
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
      const raw = await store.get(r.sha256);
      if (!raw) {
        missingBlobs++;
        continue;
      }
      await db
        .insert(searchDocuments)
        .values({
          workspaceId: r.workspaceId,
          evidenceItemId: r.id,
          textFolded: fold(new TextDecoder().decode(raw)),
        })
        .onConflictDoNothing({ target: searchDocuments.evidenceItemId });
      indexed++;
    }
    cursor = rows[rows.length - 1]!.id;
    if (rows.length < BATCH) break;
  }
  return { indexed, missingBlobs };
}
