-- Đường lùi của 0022_rate_limit: mất bộ đếm giới hạn tốc độ (không mất dữ liệu nghiệp vụ — bảng chỉ là bộ đếm
-- tạm thời tự dựng lại). Sau khi lùi, code cũ chạy với storage "memory" trừ khi cũng revert src/auth/auth.ts.
DROP TABLE IF EXISTS "rate_limit";
-- Xoá dòng sổ để migrator chạy lại 0022 khi deploy lại (created_at = `when` trong meta/_journal.json).
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1796005604495;
