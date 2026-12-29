# Đối chiếu cấu hình và phạm vi AI

- [x] `T-710` Đối chiếu README với cấu hình máy chủ và kiểm tra phạm vi mô hình đe dọa. (nguồn: AUD-DOC-002, AUD-DOC-003; files: README.md, docs/ops/AUDIT-STATUS.md) — Gate: `npx vitest run tests/config/repo-docs.test.ts tests/config/env.test.ts`

Ở 6b157c50, 50 ca đã đạt. Tách hai dòng trong README để người cài biết phải đặt tên mô hình khi bật điểm cuối. Việc kiểm tài liệu không xác nhận hệ thống đã sẵn sàng gửi dữ liệu ra ngoài.
