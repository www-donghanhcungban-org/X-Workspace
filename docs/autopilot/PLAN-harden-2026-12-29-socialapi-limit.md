# Giới hạn thân webhook SocialAPI khi đọc

- [x] `T-706` Dừng đọc khi vượt 256 KiB dù thiếu độ dài hoặc khai nhỏ. Giữ byte gốc để xác minh chữ ký. (nguồn: AUD-SEC-002; files: app/api/webhooks/socialapi/[connectionId]/route.ts, tests/inbox/integration-patterns.test.ts, tests/security/attack/webhook-forgery.test.ts) — Gate: `npx vitest run tests/inbox/integration-patterns.test.ts tests/security/attack/webhook-forgery.test.ts`

Trước sửa, hai ca vượt trần vẫn đọc lần thứ ba. Sau sửa, hủy luồng ngay ở lần thứ hai, trả 413 và không ghi dữ liệu. Đúng 262144 byte vẫn nhận sự kiện có chữ ký hợp lệ. Cần review độc lập tại head trước khi nhập.
