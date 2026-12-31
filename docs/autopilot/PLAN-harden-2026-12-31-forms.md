# Gửi lại sau khi mất phản hồi

- [x] `T-741` Giữ khoá khi sửa rồi hoàn nguyên, nhận cả sự kiện input, kiểm khoá rỗng và chặn cấp khoá khi sai dữ liệu. (nguồn: AUD-CODE-108, AUD-CODE-109, AUD-CODE-110; files: app/_components/use-request-id.ts, app/app/create-workspace-form.tsx, app/app/[workspaceId]/projects/[projectId]/forms.tsx, tests/app/create-request-id.test.tsx, tests/forms/create-idempotency.test.ts, docs/autopilot/DECISIONS.md, docs/ops/AUDIT-STATUS.md) — Gate: `npx vitest run tests/app/create-request-id.test.tsx tests/forms/create-idempotency.test.ts`
