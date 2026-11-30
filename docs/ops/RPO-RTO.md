# RPO/RTO: chỉ mục tìm kiếm (DB-SEARCH-001)

Cập nhật: 2026-11-30. `search_documents` (chỉ mục tìm kiếm toàn văn, `src/db/schema.ts`) suy ra được 100% từ
`evidence_items` nối kho blob (nguồn sự thật) — **RPO = 0** cho riêng bảng này: mất/hỏng không mất dữ liệu
nghiệp vụ, chỉ mất khả năng tìm kiếm tạm thời. **RTO** = thời gian chạy lại `scripts/reindex.ts`, đo và ghi ở
bảng dưới mỗi lần chạy thật hoặc diễn tập.

Sao lưu/khôi phục Postgres + kho blob (RPO/RTO của toàn hệ thống, khác phần này): xem
[`restore-drills.md`](restore-drills.md) và [`runbooks/restore-database.md`](runbooks/restore-database.md).

## Chạy

```bash
DATABASE_URL=... BLOB_DIR=... npx tsx scripts/reindex.ts
```

Xoá sạch `search_documents` rồi dựng lại theo lô (500 mục/lượt) từ `evidence_items` nối `evidence_blobs`;
lũy đẳng, chạy lại an toàn. Bằng chứng có dòng nhưng blob không đọc được (đĩa hỏng, dọn sai) được đếm riêng
(`missingBlobs`), không chặn phần còn lại — xem log để biết có cần chạy thêm
[`runbooks/restore-blobs.md`](runbooks/restore-blobs.md) hay không.

## Nhật ký (máy tự ghi thêm dòng sau mỗi lần script chạy xong; không sửa tay các dòng cũ)

| Ngày       | Môi trường                                                                       | Số mục | Thời gian (RTO đo) | Thiếu blob | Người/script chạy  |
| ---------- | -------------------------------------------------------------------------------- | ------ | ------------------ | ---------- | ------------------ |
| 2026-11-30 | sandbox (xác minh T-610, Postgres tạm, 2 lượt liên tiếp cùng kết quả — lũy đẳng) | 1      | 0.1s               | 0          | scripts/reindex.ts |
