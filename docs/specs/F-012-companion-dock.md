---
status: approved
approved_by: phiên chính (D-185)
approved_at: 2026-12-27
feature: F-012
requirements: [R-012]
---

# SPEC F-012 — Dock điều phối Companion

Trạng thái: Approved for implementation

## 1. Mục tiêu

Khi người vận hành đang dùng ứng dụng khác, chỉ ra cửa sổ Companion cần xem và hỗ trợ tiếp quản đúng ô. Không thay taskbar, giữ thao tác gửi tin trong web. Tùy chọn theo lần chạy trên Windows 11 x64.

## 2. Tiêu chí chấp nhận

### AC-01 — Tiếp quản một ô

- Given một phiên có thanh điều khiển và ô trong workspace đang nghỉ hoặc hoạt động
- When người dùng chọn ô còn hợp lệ
- Then đánh dấu tiếp quản ngay, đợi agent ngừng thao tác rồi mới yêu cầu đưa đúng cửa sổ lên. Nếu không xác minh được, giữ dừng và báo người dùng kiểm tra.

### AC-02 — Kênh điều khiển giới hạn

- Given kết nối stdin và stdout với tiến trình con
- When bản tin đến theo nhiều mẩu, sai JSON hoặc quá 16 KiB
- Then chỉ đọc dòng hoàn chỉnh và đóng kênh lỗi. Không chuyển môi trường proxy, tên khách, nội dung, URL hay khóa sang thanh.

### AC-03 — Đích không còn hợp lệ (ca lỗi)

- Given ô đã đổi phiên bản, chuyển trang, kết thúc hoặc không thuộc phiên hiện tại
- When nhận yêu cầu cũ, lệnh trùng, lệnh thừa trường hoặc lệnh gửi
- Then không chọn ô sai và không gửi tin. Kiểm tra lại đích sau khi chờ. Xóa dấu cần chú ý khi ô đổi lượt, đóng hoặc được tiếp quản.

### AC-04 — Dừng và chạy nhóm

- Given có ô dừng riêng, ô do người giữ, ô lỗi và ô đang hoạt động
- When dừng rồi chạy lại nhóm bằng Dock
- Then chỉ trả quyền cho những ô còn dừng bởi Dock. Đóng thanh không chạy lại những ô vừa dừng. Nút Về lưới không tự nhả agent.

### AC-05 — Số tổng theo quyền

- Given trang của đúng workspace đang đăng nhập
- When đọc GET /app/{workspaceId}/dock qua Chrome
- Then chỉ trả số tổng được phép. Không đếm nháp đã xếp gửi. Ẩn số đối soát, Hermes và AI nếu thiếu quyền hoặc cấu hình tương ứng. Từ chối người đã bị gỡ. Không dùng số lượt làm số nháp.

### AC-06 — Mất tiến trình con (ca lỗi)

- Given Companion đã mở thanh bằng --dock
- When mất luồng, thiếu EXE hoặc đóng thanh
- Then ngừng nhận và gửi lệnh trên kênh, vẫn giữ điều khiển trong Chrome. Không mở cổng dự phòng.

## 3. Ca biên

| Nhóm | Ca cụ thể | Hành vi mong đợi | AC |
| --- | --- | --- | --- |
| Rỗng/null | Máy chủ cũ, mất số liệu | Hiện chưa cập nhật, phân biệt với 0 | AC-05 |
| Cực đại/độ dài | Bản tin quá 16 KiB | Đóng kênh | AC-02 |
| Trùng lặp/idempotency | Gửi lại cùng mã yêu cầu | Chỉ tiếp quản một lần | AC-03 |
| Song song | Người đang gõ khi chạy lại nhóm | Không nhả ô của người | AC-04 |
| Mất mạng giữa chừng | Proxy ngừng | Không mở kết nối trực tiếp | AC-05 |
| Thời gian/múi giờ | Chờ agent quá 2,5 giây | Giữ dừng và yêu cầu kiểm tra | AC-01 |
| Quyền | Thành viên bị gỡ | Không trả tổng | AC-05 |
| Tiền/đơn vị | Lượt AI 24 giờ | Không quy đổi thành tiền hay token | AC-05 |

## 4. Phạm vi nghiệm thu trên Windows

Bàn phím, chuột, chọn màn hình, DPI và vùng làm việc, độ chính xác của tiêu điểm và độ trễ phải được xác nhận trên máy thật. Thanh mở ở chế độ thử khi chạy EXE riêng. Không đăng ký phím hệ thống, không cài dịch vụ nền.

## 10. Câu hỏi mở

- [x] Có thay taskbar không? — Đã quyết: D-185, dùng thanh Rust riêng theo phiên.

## 12. Truy vết

`tests/companion/dock.test.ts`, `e2e/companion.spec.ts`, `dock/src/main.rs`, `dock/src/windows.rs` và kế hoạch tại `docs/work/2026-12-27-companion-dock/working.md`.
