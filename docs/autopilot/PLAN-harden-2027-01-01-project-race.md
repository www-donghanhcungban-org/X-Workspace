# Xoá đồng thời với gửi lại

- [x] `T-751` Chặn tái tạo ID khi xoá hoàn tất giữa hai lượt đọc. (nguồn: AUD-CODE-120; files: src/knowledge/service.ts, tests/auth/members.pg.test.ts, docs/ops/AUDIT-STATUS.md, docs/autopilot/DECISIONS.md, PROGRESS.md) — Gate: `npx vitest run tests/auth/members.pg.test.ts tests/retention/erasure.test.ts`
