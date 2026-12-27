---
status: accepted
implementation-status: in-progress
date: 2026-12-27
decision-makers: phiên chính (D-185)
consulted: docs/adr/0016-companion-windows.md, docs/adr/0017-social-egress-proxy.md
informed: chủ dự án
---

# ADR-0018 · Thanh nổi Companion

## Bối cảnh

Khi dùng F-010 với 4–8 cửa sổ, người dùng phải tìm ô chờ duyệt trong lúc làm việc ở ứng dụng khác. Số lượt agent đã chạy không cho biết còn bao nhiêu nháp mở. Quyền gửi tin vẫn thuộc về người dùng trong trang hội thoại.

## Các phương án đã cân nhắc

1. Chỉ thêm thanh tổng trong trang web. Cách này tận dụng giao diện có sẵn nhưng bị che khi người dùng chuyển sang ứng dụng khác.
2. Dựng tiến trình con Rust với điều khiển Win32 và DWM. Tách được vòng đời giao diện, không cần cấp tài khoản cho tiến trình này và tận dụng được phiên Chrome.
3. Dùng toàn bộ shell thay taskbar. Phải xử lý phím hệ thống, phục hồi khi lỗi, tương thích giữa các phiên bản Windows và giấy phép của mã phụ thuộc.

## Quyết định

Chọn phương án 2 cho F-012. Chỉ bật theo từng lần chạy có `--dock`. Tự dựng thanh với windows-sys, không sao chép mã hay tài sản Smooth. Giữ MIT, không thay taskbar. Companion xác nhận lại mã phiên, số ô và phiên bản trước khi dừng để tiếp quản. Lệnh không được chứa đích URL hay thao tác gửi. Bản tin stdin/stdout tối đa 16 KiB và tiến trình con chỉ nhận các biến môi trường hệ thống cần thiết.

Ngoại lệ với ADR-0016 là GET tổng theo workspace, chỉ đọc, dùng phiên và proxy của Chrome. Quyền được kiểm trong giao dịch cùng lúc với việc đếm. Không chuyển nội dung hay thông tin định danh khách qua ống và không ghi số liệu xuống đĩa.

## Hệ quả

- Đóng thanh không kết thúc Chrome. Ô vừa dừng vẫn chờ người trả quyền. Nếu mất dữ liệu máy chủ, chỉ hiện trạng thái từng cửa sổ và không tự thử đường mạng khác.
- Tốn thêm một tiến trình và cần kiểm tra hành vi cửa sổ trên Windows 11. Người đã kiểm soát máy cục bộ vẫn có thể đọc profile. Lưu lượng mạng có thể tính lặp khi dùng VPN.
- Đường lùi là bỏ cờ `--dock`, tiếp tục dùng bảng điều khiển cũ và có thể gỡ riêng route mà không cần đổi cơ sở dữ liệu.

Xem [kế hoạch đo và nghiệm thu](../work/2026-12-27-companion-dock/working.md).
