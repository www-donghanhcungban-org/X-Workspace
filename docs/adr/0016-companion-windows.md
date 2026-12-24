---
status: accepted
implementation-status: in-progress
date: 2026-12-24
decision-makers: phiên chính (D-178, D-179)
consulted: docs/adr/0006-outbound-actions.md, docs/research/2026-12-24-companion-windows.md
informed: chủ dự án
---

# ADR-0016: Companion mở nhiều cửa sổ Chrome cho agent

## Bối cảnh

Chủ dự án muốn chia màn hình thành 4–8 cửa sổ, agent thao tác như người với nhịp ngẫu nhiên, luôn dùng nhân Chrome mới nhất, trang thu nhỏ 50%. Dự án đã có AI soạn nháp, sổ hành động gửi tin và quy tắc người duyệt trước khi gửi (ADR-0006). D-039 và D-040 đã loại việc tự động hoá trình duyệt trên Facebook và Instagram.

## Các phương án đã cân nhắc

1. Trang web chia ô, agent chạy ở máy chủ: không cần cài gì trên máy, nhưng không phải cửa sổ Chrome thật và cần thêm bảng, hàng đợi, quyền.
2. Companion trên máy người dùng, thao tác qua giao diện X-Workspace trong Chrome thật (chọn).
3. Companion điều khiển thẳng Facebook/Zalo và giấu dấu hiệu tự động hoá: trái điều khoản Meta và Zalo, dễ mất tài khoản, không có biên nhận đáng tin để chống gửi trùng.

## Quyết định

Chọn phương án 2.

- Mã ở `companion/`, chạy bằng Node trên máy người dùng, không vào image máy chủ. Vẫn là một đơn vị triển khai theo ADR-0007: Companion là máy khách, không phải dịch vụ.
- Dùng Chrome for Testing kênh Stable do `@puppeteer/browsers` tải, điều khiển bằng Playwright đã có trong dự án. Hồ sơ riêng, tách khỏi Chrome hằng ngày.
- Agent thao tác qua giao diện nên máy chủ kiểm quyền, module, ngân sách AI như với người. Không thêm API.
- Đọc nội dung từ DOM, không dùng OCR: chính xác tuyệt đối với chữ, không tốn mô hình thị giác.
- Hai lớp chặn: danh sách cho phép trước khi bấm, và chốt trong trang huỷ cú bấm rơi sai phần tử. Trang chính không rời khỏi địa chỉ X-Workspace.
- Nhịp giống người để người giám sát theo dõi kịp và để dàn tải. Không dùng nó để che việc tự động hoá: thanh trạng thái luôn ghi rõ là agent, thông báo tự động hoá của Chrome được giữ nguyên.

## Hệ quả

- Tốt: không đổi máy chủ hay CSDL; gỡ được bằng cách xoá một thư mục; mọi thao tác nhìn thấy được.
- Đánh đổi: máy phải bật và mở khoá; agent phụ thuộc nhãn trên giao diện (có test giữ khớp); trí nhớ mất khi khởi động lại, khi đó agent đọc lại nhưng không soạn nháp trùng.
- Tự gửi tin vẫn cần quyết định riêng (RM-10), không mở qua đường này.

## Đường lùi

Gỡ `companion/`, script `companion` và phụ thuộc `@puppeteer/browsers`. Người dùng xoá `~/.x-workspace/companion` để bỏ Chrome và phiên đăng nhập.
