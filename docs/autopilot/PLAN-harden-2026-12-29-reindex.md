# Dựng lại chỉ mục khi nguồn thay đổi

- [x] `T-714` Giữ chỉ mục đang dùng, kiểm tra lại bằng chứng trước khi ghi và thử qua ranh giới 500 mục. (nguồn: AUD-CODE-010, AUD-TEST-002; files: src/search/reindex-core.ts, scripts/reindex.ts, tests/search/reindex.test.ts, tests/search/reindex.pg.test.ts, docs/ops/RPO-RTO.md) — Gate: `npx vitest run tests/search`

Ngày 29/12/2026, trước sửa, lỗi kho làm mất toàn bộ chỉ mục và xoá trong lúc đọc gây lỗi khóa ngoại 23503. Sau sửa, 37 ca đạt với TEST_DATABASE_URL trỏ PostgreSQL 16 tạm. Ca hai kết nối xác nhận tiến trình dựng chỉ mục bị chặn bởi giao dịch xoá rồi bỏ qua mục đã xoá. Thiếu biến này thì ca PostgreSQL không chạy.

Kiểm thử PGlite xác nhận lỗi đọc giữ nguyên dòng cũ, tệp bị mất chỉ gỡ dòng tương ứng, mục còn sống sau thao tác xoá vẫn tìm được và lô 501 mục có đủ nội dung mới. Nếu quá trình bị gián đoạn, chạy lại để đồng bộ các mục còn lại.

Review #291 tái hiện 40P01 khi xoá cả workspace. AUD-CODE-088 bổ sung thứ tự khoá workspace rồi mới đến bằng chứng và kiểm lại workspace khi gặp lỗi module. Cả 38 ca tìm kiếm đạt với PostgreSQL 16 tạm, gồm hai tình huống chờ xoá.
