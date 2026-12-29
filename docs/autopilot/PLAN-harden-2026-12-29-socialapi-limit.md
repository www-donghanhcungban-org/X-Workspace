# Giới hạn thân webhook SocialAPI khi đọc

- [x] `T-706` Dừng đọc khi vượt 256 KiB dù thiếu độ dài hoặc khai nhỏ. Giữ byte gốc để xác minh chữ ký. (nguồn: AUD-SEC-002; files: app/api/webhooks/socialapi/[connectionId]/route.ts, tests/inbox/integration-patterns.test.ts, tests/security/attack/webhook-forgery.test.ts) — Gate: `npx vitest run tests/inbox/integration-patterns.test.ts tests/security/attack/webhook-forgery.test.ts`

Trước sửa, hai ca vượt trần vẫn đọc lần thứ ba. Sau sửa, hủy luồng ngay ở lần thứ hai, trả 413 và không ghi dữ liệu. Đúng 262144 byte vẫn nhận sự kiện có chữ ký hợp lệ. Cần review độc lập tại head trước khi nhập.

D-207 sau review #284. Ca gọi thẳng POST bỏ qua bước Next Proxy đệm thân đến EOF. Chạy `npm run build && npx playwright test e2e/webhook-stream.spec.ts` để kiểm qua HTTP khi bên gửi chưa kết thúc. Chỉ đường SocialAPI có một đoạn ID nhận luồng trực tiếp. Route tự kiểm nguồn trước khi đọc và đặt header bảo mật cho phản hồi POST.
