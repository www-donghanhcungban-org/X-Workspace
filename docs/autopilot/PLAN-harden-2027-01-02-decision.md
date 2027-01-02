# Bảo vệ form ghi quyết định

- [x] `T-778` Chặn gửi trước khi có thể gắn mã yêu cầu cho quyết định. (nguồn: FE-FORM-007; files: app/app/[workspaceId]/projects/[projectId]/forms.tsx, tests/app/project-forms.test.tsx, docs/autopilot/DECISIONS.md) — Gate: `npx vitest run tests/app/project-forms.test.tsx tests/app/create-request-id.test.tsx`
