# Giữ quyết định khi phản hồi bị cắt

- [x] `T-744` Cắt phản hồi ghi quyết định, giữ nội dung và khoá, gửi lại chỉ có một quyết định. (nguồn: AUD-CODE-107; files: app/app/[workspaceId]/projects/[projectId]/actions.ts, app/app/[workspaceId]/projects/[projectId]/forms.tsx, tests/app/create-request-id.test.tsx, tests/app/project-forms.test.tsx, tests/forms/project-actions.test.ts, tests/security/attack/stored-xss.test.ts, e2e/documents.spec.ts, docs/autopilot/DECISIONS.md, docs/ops/AUDIT-STATUS.md, PROGRESS.md) — Gate: `npm run e2e -- e2e/documents.spec.ts -g AUD-CODE-107 --workers=2`
