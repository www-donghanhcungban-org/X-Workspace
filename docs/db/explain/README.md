# Bằng chứng kế hoạch truy vấn

Các tệp kế hoạch là ảnh chụp bằng chứng; kiểm thử luôn chạy EXPLAIN và kiểm tra kế hoạch mới trong bộ nhớ. Để cập nhật ảnh chụp khi truy vấn hoặc chỉ mục thay đổi, chạy:

```sh
EXPLAIN_OUTPUT_DIR=docs/db/explain npx vitest run tests/db/perf/core-queries.test.ts
```

Xem lại diff trước khi commit. Thời gian và ID trong kế hoạch có thể thay đổi giữa các lần chạy.
