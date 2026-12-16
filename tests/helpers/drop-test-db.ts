import pg from "pg";

/**
 * Xoá DB tạm của một test tích hợp SAU `pool.end()`.
 *
 * `pool.end()` chỉ gửi lệnh đóng; backend phía máy chủ có thể còn sống thêm một lúc. Nếu `drop … with (force)` chạy
 * ngay, nó giết backend đó và gửi `57P01` (terminating connection due to administrator command). Client của pool
 * vẫn giữ `idleListener` (pg-pool không gỡ khi `end()`), nó chuyển lỗi lên `pool.emit("error")`; test không nghe sự
 * kiện đó nên EventEmitter ném lỗi → uncaught exception làm vitest đỏ dù mọi test xanh (lỗi thấy ở CI: gate (3)).
 * Nên đợi tới khi không còn kết nối tới DB rồi mới xoá; `with (force)` giữ lại làm lưới cuối cho kết nối bị bỏ quên.
 */
export async function dropTestDatabase(
  adminUrl: string | undefined,
  dbName: string,
  { waitMs = 5000, stepMs = 50 }: { waitMs?: number; stepMs?: number } = {},
): Promise<void> {
  // Tên do test tự sinh; chặn mọi thứ ngoài định danh an toàn (và ≤ 63 ký tự của Postgres) trước khi nối vào DDL.
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(dbName)) {
    throw new Error(`tên DB không hợp lệ: ${dbName}`);
  }
  // Số đo thời gian phải hữu hạn: NaN làm `deadline` là NaN, `Date.now() >= NaN` luôn sai → vòng đợi không bao giờ dừng.
  if (!Number.isFinite(waitMs) || !Number.isFinite(stepMs) || stepMs <= 0) {
    throw new Error("waitMs/stepMs phải là số hữu hạn, stepMs > 0");
  }
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    const deadline = Date.now() + waitMs;
    for (;;) {
      const { rows } = await admin.query<{ n: number }>(
        "select count(*)::int as n from pg_stat_activity where datname = $1",
        [dbName],
      );
      if ((rows[0]?.n ?? 0) === 0 || Date.now() >= deadline) break;
      await new Promise((resolve) => setTimeout(resolve, stepMs));
    }
    // Bọc định danh: tên trùng từ khoá dành riêng (vd `user`) vẫn chạy được thay vì lỗi cú pháp.
    await admin.query(
      `drop database if exists ${admin.escapeIdentifier(dbName)} with (force)`,
    );
  } finally {
    await admin.end();
  }
}
