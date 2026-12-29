# RPO/RTO: chỉ mục tìm kiếm (DB-SEARCH-001)

Cập nhật ngày 29/12/2026. `search_documents` (chỉ mục tìm kiếm toàn văn, `src/db/schema.ts`) suy ra được 100% từ
`evidence_items` nối kho blob (nguồn sự thật) — **RPO = 0** cho riêng bảng này: mất/hỏng không mất dữ liệu
nghiệp vụ, chỉ mất khả năng tìm kiếm tạm thời. **RTO** = thời gian chạy lại `scripts/reindex.ts`, đo và ghi ở
bảng dưới mỗi lần chạy thật hoặc diễn tập.

Sao lưu/khôi phục Postgres + kho blob (RPO/RTO của toàn hệ thống, khác phần này): xem
[`restore-drills.md`](restore-drills.md) và [`runbooks/restore-database.md`](runbooks/restore-database.md).

## Chạy

```bash
DATABASE_URL=... BLOB_DIR=... npx tsx scripts/reindex.ts
```

Đọc từng lô 500 mục từ `evidence_items` nối `evidence_blobs`. Mỗi giao dịch chỉ cập nhật một mục sau khi
kiểm tra lại nguồn. Bằng chứng đã bị xoá trong lúc đọc sẽ được bỏ qua. Khi kho xác nhận thiếu tệp,
lệnh gỡ dòng chỉ mục tương ứng và tăng `missingBlobs`. Xem [hướng dẫn khôi phục tệp](runbooks/restore-blobs.md).

Nếu kho báo lỗi đọc, lệnh dừng. Những mục đã cập nhật vẫn dùng được, các mục chưa xử lý giữ nguyên phiên bản trước.
Sau khi sửa lỗi, chạy lại từ đầu để hoàn tất. Chạy lại không tạo dòng trùng.

## Nhật ký (máy tự ghi thêm dòng sau mỗi lần script chạy xong; không sửa tay các dòng cũ)

| Ngày       | Môi trường                                                                       | Số mục | Thời gian (RTO đo) | Thiếu blob | Người/script chạy  |
| ---------- | -------------------------------------------------------------------------------- | ------ | ------------------ | ---------- | ------------------ |
| 2026-11-30 | sandbox (xác minh T-610, Postgres tạm, 2 lượt liên tiếp cùng kết quả — lũy đẳng) | 1      | 0.1s               | 0          | scripts/reindex.ts |
