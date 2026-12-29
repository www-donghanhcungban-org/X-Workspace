# Phân biệt mốc thử và phiên bản cần khôi phục

- [x] `T-711` Thay danh sách lùi lịch sử bằng hướng dẫn đối chiếu journal với CSDL và bản đích. (nguồn: AUD-DATA-008; files: docs/RUNBOOK.md, docs/ops/AUDIT-STATUS.md) — Gate: `npx vitest run tests/db/rollback-drill.test.ts tests/config/repo-docs.test.ts`

Ngày 29/12/2026, trên 6b157c50, bộ thử lùi 21 migration từ 0040 đến 0020 rồi tiến lại trên PGlite. Chưa diễn tập đổi image ứng dụng hoặc lùi CSDL thật.
