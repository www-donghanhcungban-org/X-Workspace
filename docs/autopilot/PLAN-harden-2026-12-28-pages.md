# Tiếp tục đồng bộ danh sách hội thoại

- [x] `T-683` Giữ mốc tiếp tục danh sách theo tài khoản qua các lượt đồng bộ, phân biệt với mốc đọc tin trong từng hội thoại. Thử 6 trang, lặp sự kiện, ngắt sau trang 5, khởi động lại, cursor hết hiệu lực và hai nguồn độc lập (nguồn: audit:AUD-CODE-074; files: src/conversations/sync.ts, tests/conversations/, tests/db/migration-data.test.ts, tests/db/member-user-fk.test.ts, src/db/schema.ts, drizzle/, docs/ops/) — Gate: `npx vitest run tests/conversations/sync-fair.test.ts -t AUD-CODE-074`
