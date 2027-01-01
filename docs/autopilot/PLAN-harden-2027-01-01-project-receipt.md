# Biên nhận tạo dự án sau nâng cấp

- [x] `T-750` Kiểm dấu xoá trước biên nhận, giữ xác nhận ghi khi lỗi đọc và báo đúng lý do. (nguồn: AUD-CODE-117, AUD-CODE-118, AUD-CODE-119; files: src/knowledge/service.ts, src/auth/errors.ts, src/actions/labels.ts, app/app/[workspaceId]/documents/actions.ts, tests/actions/labels.test.ts, tests/retention/erasure.test.ts, tests/forms/documents-actions.test.ts, docs/ops/AUDIT-STATUS.md, docs/autopilot/DECISIONS.md, PROGRESS.md) — Gate: `npx vitest run tests/retention/erasure.test.ts tests/forms/documents-actions.test.ts tests/actions/labels.test.ts`
