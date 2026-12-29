# Ưu tiên bàn giao và trần khối Autopilot

- [x] `T-701` Khi có nhiều việc cũ, phần bàn giao còn vừa phải được giữ dù có ký tự thoát và emoji. Khối Autopilot gồm tiêu đề và dòng trống dài tối đa 2400 ký tự, giữ cả verdict và checkpoint. (nguồn: AUD-HAR-015, AUD-HAR-016; files: .claude/hooks/session_context.py, tests/config/process-tooling.test.ts) — Gate: `npx vitest run tests/config/process-tooling.test.ts`
