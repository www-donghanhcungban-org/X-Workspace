# Đối chiếu quyền, hạn mức và dữ liệu

- [x] `T-707` Kiểm lại năm phát hiện bằng mã và kiểm thử tại bản ghép #281. (nguồn: AUD-SEC-003, AUD-CODE-003, AUD-DATA-007, AUD-DATA-009, AUD-CFG-002; files: docs/ops/AUDIT-STATUS.md) — Gate: `python3 .xtemplates/scripts/xt.py audit check docs/ops/AUDIT-STATUS.md`

Ngày 29/12/2026, tại 09407474, chạy `npx vitest run tests/security/attack/csrf-origin.test.ts tests/actions/request-send.test.ts tests/actions/request-send.integration.test.ts tests/config/data-classification.test.ts tests/config/env.test.ts` với TEST_DATABASE_URL trỏ PostgreSQL 16 tạm. Đạt 72/72. Không gửi tin thật. Thiếu biến này thì bộ kiểm thử nhiều kết nối bị bỏ qua.
