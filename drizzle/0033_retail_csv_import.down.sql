-- Lùi bỏ ba bảng nhập CSV (F-009): dữ liệu doanh số/tồn đã nhập và lịch sử lô MẤT; danh mục cửa hàng giữ nguyên. Nhập lại tệp sau khi áp lại.
DROP TABLE IF EXISTS "retail_stock_daily";
DROP TABLE IF EXISTS "retail_sales_daily";
DROP TABLE IF EXISTS "retail_import_batches";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797249403782;
