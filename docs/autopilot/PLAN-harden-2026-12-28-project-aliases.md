# Bí danh trên trang chi tiết dự án

- [x] `T-676` Lấy đúng ID bí danh từ lần đọc hồ sơ đã kiểm quyền thay vì quét lại cả workspace. Kiểm câu truy vấn khi có 200 dự án và giữ danh sách tên tương thích (nguồn: audit:AUD-PERF-003; files: src/knowledge/service.ts, app/app/[workspaceId]/projects/[projectId]/page.tsx, tests/knowledge/, e2e/documents.spec.ts) — Gate: `npx vitest run tests/knowledge/project-page-queries.test.ts tests/knowledge/decisions.test.ts`
