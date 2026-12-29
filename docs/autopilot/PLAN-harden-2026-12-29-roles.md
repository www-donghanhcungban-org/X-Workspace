# Quyền mặc định sau migration

- [x] `T-702` Chỉ cấp quyền ứng dụng mặc định trên bảng và sequence do xw_migrate tạo trong public. Thử riêng bảng mới của quản trị và quyền DDL trên PostgreSQL 16 tạm. (nguồn: AUD-CFG-003; files: scripts/db-roles.sql, docs/ops/runbooks/db-roles.md, tests/config/db-roles.test.ts, tests/db/roles.sh) — Gate: `npx vitest run tests/config/db-roles.test.ts`
