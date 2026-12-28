# Phản hồi khi gửi biểu mẫu trước lúc tải mã trang

- [x] `T-672` Kiểm tra phản hồi POST trực tiếp cho thời hạn lưu tin và đồng ý AI ở Tổng quan, gồm cả lỗi nhập liệu. Giữ kiểm quyền trong dịch vụ và trạng thái sau tải lại (nguồn: audit:AUD-CODE-032; files: app/_components/action-state.ts, app/app/[workspaceId]/page.tsx, app/app/[workspaceId]/retention-form.tsx, app/app/[workspaceId]/ai-consent-form.tsx, tests/app/retention-form.test.tsx, e2e/rights.spec.ts, docs/ops/AUDIT-STATUS.md) — Gate: `npm run e2e -- e2e/rights.spec.ts --workers=2`
