# Ổn định kiểm thử PostgreSQL

Bản kiểm tra tổng hợp ngày 28/12 làm đổi cả hai tệp theo dõi trong Git vì kế hoạch truy vấn chứa UUID và số đo mới. Mỗi lượt vẫn phải chạy truy vấn thật trên dữ liệu tổng hợp. Chỉ tạo lại bản lưu khi người chạy yêu cầu. Bổ sung T-663 sau khi đo coverage phát hiện cả 60 lượt tranh chấp có cùng thứ tự.

## Task

- [x] `T-662` Chạy kiểm thử truy vấn không thay đổi báo cáo đã lưu, giữ phép kiểm quét tuần tự và cho phép cập nhật rõ ràng khi truy vấn đổi (nguồn: blueprint:DB-PERF-001; files: tests/db/perf/, docs/db/explain/, BLUEPRINT.md, docs/autopilot/DECISIONS.md) — Gate: `npx vitest run tests/db/perf && git diff --exit-code -- docs/db/explain`
- [x] `T-663` Cố định hai thứ tự gửi và sửa nháp trong kiểm thử PostgreSQL. Giữ 60 lượt đua tự do và kiểm tra lý do từ chối của bên thua (nguồn: tests/actions/drafts.pg.test.ts; files: tests/actions/, docs/autopilot/DECISIONS.md) — Gate: `test -n "$TEST_DATABASE_URL" && npx vitest run tests/actions/drafts.pg.test.ts`
