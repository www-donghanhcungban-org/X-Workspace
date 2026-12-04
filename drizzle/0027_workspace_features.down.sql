-- Lùi sẽ xoá trạng thái cờ đã tạo; chỉ dùng sau khi đã xử lý dữ liệu tương ứng.
DROP TABLE IF EXISTS "workspace_features";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1796428800000;
