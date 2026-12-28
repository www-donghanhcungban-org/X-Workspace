# Giữ ô soạn khi ngắt phản hồi lưu nháp

- [x] `T-675` Tách kết quả lưu khỏi nội dung tải lại của trang. Kiểm giữ chữ khi cắt thân phản hồi đã lưu, tải lại đúng phiên bản và không tự phát lại POST (nguồn: audit:AUD-CODE-034; files: app/app/[workspaceId]/conversations/, tests/app/draft-forms.test.tsx, e2e/conversations.spec.ts) — Gate: `npm run e2e -- e2e/conversations.spec.ts --workers=2`
