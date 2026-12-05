-- Lùi xóa danh mục và gán phạm vi được tạo sau migration; không dùng với dữ liệu chưa được xử lý.
DROP TABLE IF EXISTS "retail_region_grants", "retail_store_grants", "retail_store_channels", "retail_stores", "retail_channels", "retail_regions";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1796515200000;
