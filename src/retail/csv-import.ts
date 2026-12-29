import { and, eq, inArray, sql } from "drizzle-orm";

import { fileSha256Of } from "../actions/text-hash";
import { recordAudit } from "../audit/record";
import { requireAction } from "../auth/access";
import { UUID } from "../auth/access";
import { ForbiddenError } from "../auth/errors";
import type { Db } from "../auth/members";
import {
  retailImportBatches,
  retailSalesDaily,
  retailStockDaily,
  retailStores,
  workspaces,
  type RetailImportKind,
} from "../db/schema";
import { requireFeature } from "../modules/require-feature";
import {
  CSV_MAX_REPORTED_ERRORS,
  parseRetailCsv,
  type RowError,
  type SalesRow,
  type StockRow,
} from "./csv";

export type ImportResult =
  | { status: "imported"; batchId: string; rowCount: number }
  | { status: "duplicate"; batchId: string; rowCount: number }
  | {
      status: "rejected";
      fileError: string | null;
      errors: RowError[];
      errorCount: number;
    };

const CHUNK = 1000;

/**
 * Nhập CSV doanh số/tồn theo cửa hàng (F-009, RET-02). Quyền kiểm TRƯỚC khi đọc tệp; một lỗi bất kỳ → từ chối cả tệp, không
 * ghi gì và không ghi băm (D-138). Lũy đẳng theo (workspace, loại, SHA-256 byte gốc) bằng ràng buộc duy nhất nên nhập đồng
 * thời cùng tệp chỉ tạo một lô. Cùng khoá lock workspace với thao tác phạm vi/cửa hàng để cửa hàng không bị ngừng hoạt
 * động giữa lúc kiểm và lúc ghi.
 */
export function createRetailImportService({
  db,
  moduleAvailabilityConfig,
  now = () => new Date(),
}: {
  db: Db;
  moduleAvailabilityConfig?: string;
  now?: () => Date;
}) {
  return {
    async importCsv(input: {
      actorId: string;
      workspaceId: string;
      kind: RetailImportKind;
      bytes: Uint8Array | (() => Promise<Uint8Array>);
    }): Promise<ImportResult> {
      if (!UUID.test(input.workspaceId)) throw new ForbiddenError();
      // Chỉ owner/admin (quyền quản lý cửa hàng); thành viên thường không nhập dữ liệu hộ cửa hàng.
      await requireAction(
        db,
        input.actorId,
        input.workspaceId,
        "retail.scope_manage",
      );
      await requireFeature(db, {
        workspaceId: input.workspaceId,
        id: "retail.stores",
        availabilityConfig: moduleAvailabilityConfig,
      });

      const bytes =
        typeof input.bytes === "function" ? await input.bytes() : input.bytes;
      const parsed = parseRetailCsv(input.kind, bytes, now());
      if (!parsed.ok)
        return {
          status: "rejected",
          fileError: parsed.fileError,
          errors: parsed.errors,
          errorCount: parsed.errorCount,
        };
      const rows = parsed.rows as (SalesRow | StockRow)[];
      const sha = fileSha256Of(bytes);

      return db.transaction(async (transaction) => {
        const tx = transaction as unknown as Db;
        const [ws] = await tx
          .select({ id: workspaces.id })
          .from(workspaces)
          .where(eq(workspaces.id, input.workspaceId))
          .for("no key update");
        if (!ws) throw new ForbiddenError();

        // Quyền và module có thể thay đổi khi phân tích tệp hoặc chờ khóa.
        await requireAction(
          tx,
          input.actorId,
          input.workspaceId,
          "retail.scope_manage",
        );
        await requireFeature(tx, {
          workspaceId: input.workspaceId,
          id: "retail.stores",
          availabilityConfig: moduleAvailabilityConfig,
        });
        const existing = await findBatch(tx, input, sha);
        if (existing)
          return {
            status: "duplicate" as const,
            batchId: existing.id,
            rowCount: existing.rowCount,
          };

        // Mã cửa hàng → id, chỉ cửa hàng đang hoạt động của CHÍNH workspace này; mã lạ không lộ cửa hàng workspace khác.
        const codes = [...new Set(rows.map((r) => r.storeCode))];
        const stores = await tx
          .select({ id: retailStores.id, code: retailStores.code })
          .from(retailStores)
          .where(
            and(
              eq(retailStores.workspaceId, input.workspaceId),
              eq(retailStores.active, true),
              inArray(retailStores.code, codes),
            ),
          );
        const idOf = new Map(stores.map((s) => [s.code, s.id]));
        const errors: RowError[] = [];
        let errorCount = 0;
        for (const r of rows)
          if (!idOf.has(r.storeCode)) {
            errorCount++;
            if (errors.length < CSV_MAX_REPORTED_ERRORS)
              errors.push({
                line: r.line,
                column: "store_code",
                reason: "không có cửa hàng đang hoạt động với mã này",
              });
          }
        if (errorCount > 0)
          return {
            status: "rejected" as const,
            fileError: null,
            errors,
            errorCount,
          };

        const [batch] = await tx
          .insert(retailImportBatches)
          .values({
            workspaceId: input.workspaceId,
            kind: input.kind,
            fileSha256: sha,
            sizeBytes: bytes.byteLength,
            rowCount: rows.length,
            createdBy: input.actorId,
          })
          .onConflictDoNothing()
          .returning({ id: retailImportBatches.id });
        if (!batch) {
          // Khoá workspace đã tuần tự hoá nên hiếm khi tới đây; vẫn trả kết quả lũy đẳng thay vì lỗi.
          const again = await findBatch(tx, input, sha);
          if (!again) throw new Error("retail_import_batch_missing");
          return {
            status: "duplicate" as const,
            batchId: again.id,
            rowCount: again.rowCount,
          };
        }

        for (let i = 0; i < rows.length; i += CHUNK) {
          const chunk = rows.slice(i, i + CHUNK);
          if (input.kind === "sales")
            await tx
              .insert(retailSalesDaily)
              .values(
                (chunk as SalesRow[]).map((r) => ({
                  workspaceId: input.workspaceId,
                  storeId: idOf.get(r.storeCode)!,
                  day: r.day,
                  sku: r.sku,
                  quantity: r.quantity,
                  revenueVnd: r.revenue,
                  batchId: batch.id,
                })),
              )
              .onConflictDoUpdate({
                target: [
                  retailSalesDaily.workspaceId,
                  retailSalesDaily.storeId,
                  retailSalesDaily.day,
                  retailSalesDaily.sku,
                ],
                set: {
                  quantity: sql`excluded.quantity`,
                  revenueVnd: sql`excluded.revenue_vnd`,
                  batchId: sql`excluded.batch_id`,
                  updatedAt: sql`now()`,
                },
              });
          else
            await tx
              .insert(retailStockDaily)
              .values(
                (chunk as StockRow[]).map((r) => ({
                  workspaceId: input.workspaceId,
                  storeId: idOf.get(r.storeCode)!,
                  day: r.day,
                  sku: r.sku,
                  onHand: r.onHand,
                  batchId: batch.id,
                })),
              )
              .onConflictDoUpdate({
                target: [
                  retailStockDaily.workspaceId,
                  retailStockDaily.storeId,
                  retailStockDaily.day,
                  retailStockDaily.sku,
                ],
                set: {
                  onHand: sql`excluded.on_hand`,
                  batchId: sql`excluded.batch_id`,
                  updatedAt: sql`now()`,
                },
              });
        }

        await recordAudit(tx, {
          workspaceId: input.workspaceId,
          actorId: input.actorId,
          action: "retail.data_imported",
          targetType: "retail_import_batch",
          targetId: batch.id,
          reason: `kind=${input.kind} rows=${rows.length} sha=${sha.slice(0, 16)}`,
        });
        return {
          status: "imported" as const,
          batchId: batch.id,
          rowCount: rows.length,
        };
      });
    },
  };
}

async function findBatch(
  tx: Db,
  input: { workspaceId: string; kind: RetailImportKind },
  sha: string,
) {
  const [row] = await tx
    .select({
      id: retailImportBatches.id,
      rowCount: retailImportBatches.rowCount,
    })
    .from(retailImportBatches)
    .where(
      and(
        eq(retailImportBatches.workspaceId, input.workspaceId),
        eq(retailImportBatches.kind, input.kind),
        eq(retailImportBatches.fileSha256, sha),
      ),
    );
  return row;
}

export type RetailImportService = ReturnType<typeof createRetailImportService>;
