# Danh sách tài khoản và dịch vụ (bàn giao, PM-HANDOVER-004)

Không ghi bí mật ở đây: chỉ ghi tên dịch vụ, ai là chủ và khoá được nạp từ đâu. Giá trị thật nằm trong biến môi trường hoặc trình quản lý bí mật của người triển khai. Chuyển giao qua cơ chế nền tảng (chuyển ownership tổ chức, mời thành viên vào kho secret dùng chung) — **không gửi qua chat/email**; mọi secret được xoay (rotate) sau khi bàn giao xong, ghi ngày xoay vào cột cuối.

| Dịch vụ                           | Dùng cho                             | Chủ hiện tại     | Chủ mới (sau bàn giao)         | Ngày chuyển    | Ngày xoay secret sau chuyển | Khoá/biến nạp từ                        | Ghi chú                                                       |
| --------------------------------- | ------------------------------------ | ---------------- | ------------------------------ | -------------- | --------------------------- | --------------------------------------- | ------------------------------------------------------------- |
| GitHub (repo `X-Workspace`)       | mã nguồn, CI, ruleset                | chủ dự án        | (chưa áp dụng — chưa bàn giao) | (chưa áp dụng) | (chưa áp dụng)              | tài khoản GitHub                        | ruleset `main`: `quality`, `gitleaks` bắt buộc                |
| SocialAPI (hosted)                | nguồn dữ liệu mạng xã hội            | chủ dự án        | (chưa áp dụng — chưa bàn giao) | (chưa áp dụng) | (chưa áp dụng)              | khoá nhà cung cấp lưu mã hoá trong CSDL | khoá thật chưa có trong môi trường phát triển (RK-001)        |
| Postgres tự host                  | dữ liệu ứng dụng, hàng đợi           | người triển khai | (chưa áp dụng — chưa bàn giao) | (chưa áp dụng) | (chưa áp dụng)              | `DATABASE_URL`                          | sao lưu theo `docs/RUNBOOK.md`                                |
| Khoá chủ mã hoá khoá nhà cung cấp | AES-256-GCM cho khoá lưu trong DB    | người triển khai | (chưa áp dụng — chưa bàn giao) | (chưa áp dụng) | (chưa áp dụng)              | biến môi trường (xem README §Cấu hình)  | mất khoá chủ = mất khả năng đọc khoá nhà cung cấp đã lưu      |
| Cổng AI (tuỳ chọn)                | gợi ý nháp trả lời                   | chủ dự án        | (chưa áp dụng — chưa bàn giao) | (chưa áp dụng) | (chưa áp dụng)              | `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` | tắt mặc định (ADR-0005)                                       |
| Tên miền, chứng chỉ TLS           | địa chỉ công khai của bản triển khai | người triển khai | (chưa áp dụng — chưa bàn giao) | (chưa áp dụng) | (chưa áp dụng)              | reverse proxy của người triển khai      | ngày hết hạn và chủ gia hạn: xem [`renewals.md`](renewals.md) |

## Quy trình chuyển giao (khi có bàn giao thật)

1. Chuyển qua cơ chế nền tảng của từng dịch vụ (GitHub: "Transfer ownership"/thêm thành viên tổ chức; kho secret: mời thành viên, không copy giá trị qua chat/email).
2. Điền "Chủ mới" + "Ngày chuyển" vào bảng trên ngay khi chuyển xong.
3. Xoay (rotate) mọi secret mà chủ cũ từng thấy được trong vòng 7 ngày sau chuyển — ghi "Ngày xoay" vào bảng.
4. Chạy `gitleaks detect` trên repo để xác nhận không secret nào lọt vào lịch sử git trong quá trình bàn giao.
5. Nếu người rời dự án: chạy luôn checklist thu hồi quyền ở [`offboarding-mau.md`](offboarding-mau.md).
