# Quyết định đã chọn biến mất khi gửi lại

- [x] `T-743` Giữ khoá khi lựa chọn cũ biến mất và người dùng quay về giá trị mặc định. (nguồn: AUD-CODE-111; files: app/_components/use-request-id.ts, tests/app/create-request-id.test.tsx, docs/autopilot/DECISIONS.md, docs/ops/AUDIT-STATUS.md, PROGRESS.md) — Gate: `npx vitest run tests/app/create-request-id.test.tsx tests/forms/create-idempotency.test.ts`
