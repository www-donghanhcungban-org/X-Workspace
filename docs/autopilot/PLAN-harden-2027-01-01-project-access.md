# Từ chối ghi dự án trước khi chờ khoá

- [x] `T-746` Từ chối người thiếu quyền trước khi chờ, kiểm lại khi quyền bị thu hồi trong lúc chờ. (nguồn: AUD-CODE-113; files: src/knowledge/service.ts, tests/auth/members.pg.test.ts, docs/autopilot/DECISIONS.md, docs/ops/AUDIT-STATUS.md, PROGRESS.md) — Gate: `npx vitest run tests/auth/members.pg.test.ts tests/knowledge/service.test.ts`
