-- Lùi mất danh sách nguồn được phép nói với khách; tài liệu và quyết định giữ nguyên. Áp lại thì mọi nguồn về nội bộ,
-- quản trị viên phải cho phép lại. Dừng outbound trước khi lùi runtime.
DROP TABLE IF EXISTS "reply_sources";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1798082199411;
