-- DB-SEC-002: vai trò ứng dụng tách khỏi vai trò migration (ít quyền nhất). Chạy một lần bằng vai trò
-- superuser/owner lúc khởi tạo CSDL; không chạy tự động trong migration thường (xem
-- docs/ops/runbooks/db-roles.md §Áp dụng cho triển khai thật — việc này thuộc nhóm (b), cần phối hợp
-- triển khai thật, chưa làm tự động ở sandbox).
--
-- Vai trò `xw_migrate`: chạy `drizzle-kit migrate`/`npx drizzle-kit push` — được tạo/sửa/xoá bảng, index,
-- ràng buộc. KHÔNG phải superuser.
CREATE ROLE xw_migrate WITH LOGIN PASSWORD :'migrate_password' NOSUPERUSER NOCREATEROLE NOCREATEDB;
GRANT ALL PRIVILEGES ON DATABASE :"dbname" TO xw_migrate;
GRANT ALL PRIVILEGES ON SCHEMA public TO xw_migrate;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO xw_migrate;

-- Vai trò `xw_app`: chạy ứng dụng lúc phục vụ request/job nền — chỉ đọc/ghi dữ liệu, không tạo/xoá bảng.
CREATE ROLE xw_app WITH LOGIN PASSWORD :'app_password' NOSUPERUSER NOCREATEROLE NOCREATEDB;
GRANT CONNECT ON DATABASE :"dbname" TO xw_app;
GRANT USAGE ON SCHEMA public TO xw_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO xw_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO xw_app;
-- Bảng drizzle.__drizzle_migrations ngoài schema public: app không cần đọc/ghi, chỉ xw_migrate.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO xw_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE ON SEQUENCES TO xw_app;

-- Xác nhận: xw_app không có quyền DDL, không phải superuser/createrole/createdb (kiểm máy: §Kiểm ở runbook).
