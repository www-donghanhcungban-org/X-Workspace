---
status: approved
approved_by: phiên chính (D-176)
approved_at: 2026-12-24
feature: F-011
requirements: [R-011]
---

# SPEC F-011 — Mạng xã hội chỉ đi qua proxy/VPN

Trạng thái: Approved for implementation

Chủ dự án yêu cầu kết nối tới mạng xã hội đi qua một mạng riêng cụ thể. Mọi gói phải qua proxy, không thì phần mạng xã hội không hoạt động. Tính năng bật mặc định và có thể tắt. Lý do thiết kế: [ADR-0017](../adr/0017-social-egress-proxy.md).

## 1. Phạm vi

- **Máy chủ:** mọi yêu cầu tới SocialAPI (Facebook, Instagram, Zalo…) và Telegram.
- **Companion:** mọi kết nối của Chrome, kể cả việc tải Chrome.
- **VPN:** `docker-compose.vpn.yml` chạy WireGuard và mở proxy cho máy chủ dùng. Mạng riêng loại khác dùng được nếu có cổng HTTP hoặc SOCKS5.

Không thuộc phạm vi: đổi proxy xoay vòng hoặc mỗi tài khoản một proxy; điểm cuối AI, GitHub và Hermes (không phải mạng xã hội). Proxy ở đây là để kiểm soát đường ra mạng, không phải để che việc tự động hoá (D-040).

## 2. Tiêu chí chấp nhận

### AC-01 — Mặc định bật, thiếu proxy thì chặn

- Given không đặt biến nào
- When máy chủ cần gọi mạng xã hội
- Then không có gói nào rời máy; ứng dụng vẫn khởi động và phần còn lại dùng được.

### AC-02 — Mọi yêu cầu đi qua proxy

- Given `SOCIAL_PROXY_URL` là `http://`, `https://` hoặc `socks5://`, có hoặc không có tài khoản
- When đồng bộ, đăng bài, gửi tin hoặc báo Telegram
- Then yêu cầu đi qua proxy và tên miền do proxy phân giải.

### AC-03 — Proxy hỏng thì dừng (ca lỗi)

- Given proxy tắt, từ chối hoặc sai mật khẩu
- When gửi tin hay đăng bài
- Then không nối thẳng; tin và bài được ghi là chưa gửi kèm lý do; đứt giữa chừng sau khi đường đã mở thì vẫn ghi là chưa rõ, không gửi lại mù.

### AC-04 — Tắt được

- Given `SOCIAL_PROXY_ENABLED=false`
- When máy chủ gọi mạng xã hội
- Then nối thẳng, kể cả khi còn `SOCIAL_PROXY_URL`; trang Kết nối ghi rõ là đang tắt.

### AC-05 — Companion

- Given X-Workspace ở máy khác
- When chạy Companion không có `--proxy` hay `XW_COMPANION_PROXY`
- Then từ chối chạy, trừ khi có `--no-proxy`; có proxy thì mọi yêu cầu đi qua proxy, WebRTC không được dùng UDP ngoài proxy, proxy hỏng thì dừng.

### AC-06 — Người dùng biết vì sao

- Given proxy đang bật, đang tắt hoặc chưa cấu hình
- When mở trang Kết nối, hoặc một lần đồng bộ, đăng bài, gửi tin bị chặn
- Then trang Kết nối ghi đúng trạng thái và cách xử lý; kết quả bị chặn nói rõ lý do là proxy và tin hay bài chưa được gửi.

## 3. Ca biên

| Nhóm                  | Ca                                  | Hành vi                                                         | AC    |
| --------------------- | ----------------------------------- | --------------------------------------------------------------- | ----- |
| Rỗng/null             | biến trống hoặc chỉ có khoảng trắng | coi như chưa đặt: vẫn bật, chặn                                 | AC-01 |
| Cực đại/độ dài        | proxy treo, không trả lời           | hết hạn theo giới hạn sẵn có của từng yêu cầu                   | AC-03 |
| Trùng lặp/idempotency | gửi tin khi proxy chập chờn         | chắc chắn chưa đi thì ghi thất bại; không chắc thì chờ đối soát | AC-03 |
| Song song             | nhiều tài khoản đồng bộ cùng lúc    | dùng chung một proxy                                            | AC-02 |
| Mất mạng giữa chừng   | VPN đứt khi đang chạy               | proxy không ra ngoài được, yêu cầu báo lỗi                      | AC-03 |
| Thời gian/múi giờ     | không có                            | không áp dụng — không phụ thuộc giờ                             | AC-01 |
| Quyền                 | thành viên thường mở trang Kết nối  | thấy trạng thái, không thấy địa chỉ hay mật khẩu proxy          | AC-06 |
| Tiền/đơn vị           | không có                            | không áp dụng — không liên quan tiền                            | AC-01 |

## 4. Bảo mật

`SOCIAL_PROXY_URL` là bí mật (có thể chứa mật khẩu): bị che khi in cấu hình, không vào thông báo lỗi. Chỉ người vận hành máy chủ đổi được. HTTPS vẫn mã hoá đầu cuối, proxy không đọc được khoá API.

## 10. Câu hỏi mở

- [x] Nâng cấp bản đang chạy mà chưa có proxy — Đã quyết: D-176, chặn theo yêu cầu "mặc định bật", có ghi chú nâng cấp.

## 12. Truy vết

`tests/security/social-fetch.test.ts`, `tests/companion/companion.test.ts`, `e2e/companion.spec.ts`, `tests/config/deploy.test.ts`. Chưa chạy thử với máy chủ WireGuard thật.

## Thay đổi

| Ngày       | Thay đổi          |
| ---------- | ----------------- |
| 2026-12-24 | Tạo spec (D-176). |
