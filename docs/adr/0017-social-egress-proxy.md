---
status: accepted
implementation-status: in-progress
date: 2026-12-24
decision-makers: phiên chính (D-180)
consulted: docs/adr/0006-outbound-actions.md, docs/adr/0015-outbound-rate-limit.md
informed: chủ dự án
---

# ADR-0017: Đường ra mạng xã hội bắt buộc qua proxy

## Bối cảnh

Chủ dự án muốn kết nối tới mạng xã hội đi qua mạng riêng cụ thể; không qua được thì phải dừng. Trước đây máy chủ dùng `fetch` toàn cục, luôn nối thẳng.

## Các phương án đã cân nhắc

1. Biến `HTTPS_PROXY` của Node: áp cho mọi kết nối (cả AI cục bộ), dễ bị `NO_PROXY` làm lọt, không phân biệt được "chưa cấu hình" để chặn.
2. Một lớp đường ra trong ứng dụng, tiêm vào từng nhà cung cấp mạng xã hội, chặn khi thiếu proxy (chọn).
3. Đặt cả container ứng dụng trong mạng của VPN: chặn chắc nhất ở tầng mạng, nhưng kéo theo CSDL, AI, GitHub và cổng web, khó tắt riêng.

## Quyết định

Chọn phương án 2, ở `src/security/social-fetch.ts`, dùng `undici` (HTTP CONNECT và SOCKS5). Mặc định bật; không có nhánh nào tự chuyển sang nối thẳng. VPN chạy thành container riêng (gluetun, MIT, ghim digest) và đưa ra một HTTP proxy, nên ứng dụng chỉ cần biết một khái niệm là proxy.

Lỗi xảy ra trước khi đường tới đích mở xong được ghi là "chắc chắn chưa gửi". Lỗi sau đó giữ luật cũ của ADR-0006: chưa rõ, không gửi lại.

Companion truyền proxy cho Chrome. Chrome không tự nối thẳng khi proxy hỏng.

## Hệ quả

- Bản đang chạy mà chưa có proxy sẽ ngừng đồng bộ, đăng và gửi sau khi nâng cấp, cho tới khi đặt `SOCIAL_PROXY_URL` hoặc `SOCIAL_PROXY_ENABLED=false`. Đây là hệ quả của yêu cầu "mặc định bật".
- Nhà cung cấp mới phải nhận `egress.fetch`; test giữ luật này cho các kênh hiện có.
- Hỗ trợ SOCKS5 của `undici` còn được đánh dấu thử nghiệm; HTTP proxy là đường nên dùng.
- Đây là chặn ở tầng ứng dụng. Muốn chặn cả ở tầng mạng thì thêm luật tường lửa ở máy chủ.

## Đường lùi

Đặt `SOCIAL_PROXY_ENABLED=false` để về hành vi cũ ngay, không cần đổi mã.
