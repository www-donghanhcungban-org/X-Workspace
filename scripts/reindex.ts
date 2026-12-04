// Tái dựng chỉ mục tìm kiếm từ nguồn sự thật (DB-SEARCH-001): xoá sạch search_documents rồi dựng lại từ
// evidence_items + kho blob. Dùng khi chỉ mục lệch (migration lùi, sự cố, đổi thuật toán fold). Lũy đẳng.
// Dùng: DATABASE_URL=... BLOB_DIR=... npx tsx scripts/reindex.ts
import { closeSync, fstatSync, openSync, writeSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

import { createFsBlobStore } from "../src/evidence/blob-store";
import * as schema from "../src/db/schema";
import { rebuildSearchIndex } from "../src/search/reindex-core";

const url = process.env.DATABASE_URL;
const blobDir = process.env.BLOB_DIR;
if (!url || !blobDir) {
  console.error("Thiếu biến DATABASE_URL hoặc BLOB_DIR");
  process.exit(1);
}

const LOG_FILE = fileURLToPath(
  new URL("../docs/ops/RPO-RTO.md", import.meta.url),
);

function appendLog(row: {
  indexed: number;
  missingBlobs: number;
  seconds: string;
}) {
  const date = new Date().toISOString().slice(0, 10);
  const env = process.env.NODE_ENV ?? "production";
  const line = `| ${date} | ${env} | ${row.indexed} | ${row.seconds}s | ${row.missingBlobs} | scripts/reindex.ts |\n`;
  // Mở "r+" (ném lỗi nếu chưa tồn tại) thay vì existsSync rồi appendFileSync riêng — tránh khoảng hở
  // TOCTOU giữa kiểm tra và ghi (js/file-system-race, CodeQL). Tài liệu phải có sẵn tiêu đề bảng trước.
  let fd: number;
  try {
    fd = openSync(LOG_FILE, "r+");
  } catch {
    return;
  }
  try {
    const { size } = fstatSync(fd);
    writeSync(fd, line, size);
  } finally {
    closeSync(fd);
  }
}

async function main(url: string, blobDir: string) {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const db = drizzle(pool, { schema });
  const store = createFsBlobStore(blobDir);
  const start = Date.now();
  try {
    const result = await rebuildSearchIndex(
      db,
      store,
      process.env.XW_MODULES_AVAILABLE,
    );
    const seconds = ((Date.now() - start) / 1000).toFixed(1);
    console.log(
      `reindex xong: ${result.indexed} mục, ${result.missingBlobs} thiếu blob, ${seconds}s`,
    );
    appendLog({ ...result, seconds });
  } catch (error) {
    // Không in chuỗi kết nối (có mật khẩu): chỉ tên lỗi và thông điệp của driver.
    console.error(
      "reindex lỗi:",
      error instanceof Error ? error.message : "không rõ",
    );
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main(url, blobDir);
