# Gửi bài khi mạng chậm

- [x] `T-667` Khóa gửi trước khi trang sẵn sàng, giữ nội dung và khóa yêu cầu khi mất phản hồi, chỉ xóa sau xác nhận (nguồn: audit:AUD-CODE-032; files: app/app/[workspaceId]/posts/, tests/app/, e2e/posts.spec.ts, docs/ops/AUDIT-STATUS.md) — Gate: `npm run e2e -- e2e/posts.spec.ts --workers=2`
- [x] `T-670` Khi mất phản hồi rồi đổi múi giờ, kiểm tra lại đúng giờ UTC đã gửi. Không quy đổi từ giờ địa phương lần thứ hai (nguồn: review #240; files: app/app/[workspaceId]/posts/, tests/app/post-form-reset.test.tsx) — Gate: `npx vitest run tests/app/post-form-reset.test.tsx`
