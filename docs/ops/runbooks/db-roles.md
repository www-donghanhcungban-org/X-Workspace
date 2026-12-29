# Tách vai trò CSDL: ứng dụng vs migration (DB-SEC-002)

`scripts/db-roles.sql` tạo hai vai trò Postgres theo nguyên tắc ít quyền nhất (OWASP Database Security
Cheat Sheet):

- `xw_migrate` — chạy `drizzle-kit migrate`, có quyền DDL (tạo/sửa/xoá bảng, index, ràng buộc). Không
  phải superuser.
- `xw_app` — ứng dụng dùng lúc phục vụ request/job nền; chỉ `SELECT/INSERT/UPDATE/DELETE` trên bảng,
  không có quyền tạo/xoá bảng.

## Chạy

```bash
psql "$ADMIN_DATABASE_URL" \
  -v dbname="$(psql "$ADMIN_DATABASE_URL" -Atc 'select current_database()')" \
  -v migrate_password="$MIGRATE_PASSWORD" -v app_password="$APP_PASSWORD" \
  -f scripts/db-roles.sql
```

Sau đó dùng hai biến môi trường riêng: `MIGRATION_DATABASE_URL` (vai trò `xw_migrate`, chỉ lúc deploy
chạy migration) và `DATABASE_URL` (vai trò `xw_app`, ứng dụng runtime dùng liên tục).

Quyền mặc định trong `public` chỉ áp dụng cho bảng và sequence mới do `xw_migrate` tạo.
Chạy tập lệnh một lần trên CSDL riêng của ứng dụng. Các lệnh `ON ALL` cấp quyền cả trên
đối tượng có sẵn, nên cần kiểm kê trước khi chạy. Với cụm đã cấu hình theo bản cũ,
kiểm tra `\ddp` và `\dp public.*` để rà quyền mặc định và quyền đã cấp. Không chạy lại
tập lệnh tạo vai trò. Thay đổi mặc định không sửa quyền của bảng cũ.

Kiểm thử trên PostgreSQL 16 tạm bằng `bash tests/db/roles.sh` (Docker, không nối mạng).

## Kiểm

```sql
SELECT rolsuper, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = 'xw_app';
-- cả ba cột phải là false
```

```bash
psql "$DATABASE_URL" -c "CREATE TABLE should_fail (id int);"  # phải báo lỗi "permission denied"
```

## Áp dụng cho triển khai thật — chưa làm tự động (nhóm b, `loop defer`)

`docker-compose.yml` hiện dùng một vai trò `social` duy nhất cho cả ứng dụng lẫn migration (ADR-0001:
một ứng dụng tự host, triển khai đơn giản). Chuyển sang hai vai trò theo script trên đụng tới thứ tự
khởi động thật (tạo vai trò trước lần migrate đầu, đổi `DATABASE_URL`/thêm `MIGRATION_DATABASE_URL` vào
biến môi trường triển khai, xoay mật khẩu) — cần phối hợp với lần triển khai thật của chủ dự án, không
làm được chỉ bằng sửa file trong sandbox. Khi triển khai thật: chạy `scripts/db-roles.sql` một lần, đổi
`DATABASE_URL` ứng dụng sang vai trò `xw_app`, thêm bước `MIGRATION_DATABASE_URL` (vai trò `xw_migrate`)
vào quy trình deploy trước khi khởi động lại ứng dụng.
