# Gọi lại cửa sổ Companion nhiều tab

- [x] `T-716` Đưa cửa sổ có tab khách lên trên ứng dụng khác, giữ tab đang chọn, ô phóng to ở trên cùng. (nguồn: F-010/AC-08, AUD-CODE-087; files: companion/session.ts, tests/companion/show-tabs.test.ts) — Gate: `npx vitest run tests/companion/show-tabs.test.ts`

## Đo thứ tự cửa sổ ngày 30/12/2026

Dùng Chrome for Testing 161.0.8219.4 trong container Debian 12 không mạng, Xvfb 1600×1000 và Openbox 3.6.1. Phiên bản lấy từ browser.version() và kiểm lại bằng chrome --version. [Video lấy mẫu ở ba giai đoạn](../ops/evidence/companion-ac08-2026-12-30.mp4) phát ở 5 khung hình/giây, không dùng để đo độ trễ. Tạo bốn cửa sổ với Target.createTarget, mỗi cửa sổ có một trang chính và một tab thứ hai đang chọn mang tiêu đề riêng. Đưa xmessage lên trước bằng xdotool. Đọc `xprop -root _NET_CLIENT_LIST_STACKING _NET_ACTIVE_WINDOW` trước và sau khi gọi hàm hiện cửa sổ với trang chính thứ hai làm ô phóng to. Kiểm tiêu đề bằng `xdotool getwindowname`. Thứ tự dưới đây tính từ dưới lên.

- Tại 7f446cca, trước và sau đều là 1, 2, 3, 4, xmessage.
- Gửi lệnh thu nhỏ và khôi phục liền nhau có lần để cửa sổ 2 dưới xmessage.
- Khi đợi Chrome báo thu nhỏ, cả ba lượt đều là xmessage, 1, 3, 4, 2. Cả bốn tiêu đề vẫn thuộc tab thứ hai.

Kiểm riêng hàm hiện cửa sổ. Chưa đo trên Windows hay WSLg. Trình quản lý cửa sổ có thể hạn chế lấy tiêu điểm. Có thể thấy hiệu ứng thu nhỏ ngắn. Dừng chuyển tiêu điểm khi phát hiện tab mới, luôn gửi lệnh khôi phục cho cửa sổ vừa yêu cầu thu nhỏ.

D-213 kiểm thêm hai trường hợp trên Chrome chạy ẩn với hồ sơ tạm và about:blank. Khi đóng trang quản lý lúc tạo phiên CDP, cửa sổ khách không nhận lệnh. Khi đóng cả cửa sổ ngay sau thu nhỏ, ô phóng to còn sống vẫn nhận lệnh hiện. Cả hai ca đều lỗi ở 206105e8 và đạt sau sửa.
