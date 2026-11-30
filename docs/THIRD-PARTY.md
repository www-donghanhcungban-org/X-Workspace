# Script bên thứ ba (FE-PERF-009, client-security.md SRI/CSP)

Danh sách script bên thứ ba được phép nạp trong UI (quảng cáo, phân tích, chat widget, v.v.). Hiện tại: **rỗng**
— xác nhận bằng `grep -rn "<script" app/ --include="*.tsx"` không có kết quả (2026-11-30). Ứng dụng chỉ dùng
`next/script`/bundle nội bộ (không có), không nhúng script ngoài nào.

| Script    | Mục đích | `async`/`defer` | Ngân sách kích thước | SRI/CSP |
| --------- | -------- | --------------- | -------------------- | ------- |
| (chưa có) | —        | —               | —                    | —       |

## Khi thêm script bên thứ ba mới

1. Dùng `next/script` với `strategy="afterInteractive"` hoặc `"lazyOnload"` — không chặn render (FE-PERF-009).
2. Thêm dòng vào bảng trên trong PR thêm script, kèm kích thước (gzip) và lý do cần script đó.
3. Thêm domain vào Content-Security-Policy (`src/security/headers.ts`) và Subresource Integrity nếu host ngoài
   hỗ trợ (`client-security.md`).
4. Chạy lại `npx lhci autorun` (`lighthouserc.json`) — `third-party-summary`/`render-blocking-resources` không
   được kéo điểm Performance xuống dưới 0,9.
