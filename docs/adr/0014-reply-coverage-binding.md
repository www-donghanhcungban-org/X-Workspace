---
status: accepted
implementation-status: in-progress
date: 2026-12-16
decision-makers: phiên chính (D-155)
consulted: docs/adr/0006-outbound-actions.md, docs/adr/0010-reliable-message-replies.md
informed: chủ dự án
---

# ADR-0014: Kiểm lại tình trạng đồng bộ trước gửi

## Bối cảnh

Con trỏ lịch sử hoặc trạng thái đồng bộ có thể đổi sau khi duyệt mà không ghi thêm tin đến. Test cho thấy worker vẫn gọi gửi theo ngữ cảnh cũ.

## Yếu tố quyết định

- Người duyệt cần biết lịch sử có thiếu và đồng bộ có lỗi.
- Hành động cũ thiếu dấu phải được duyệt lại.
- Giữ dữ liệu nháp và sổ, có đường lùi.

## Các phương án đã cân nhắc

1. Giữ kiểm tin đến và đích. Không cần migration nhưng bỏ sót thay đổi đồng bộ.
2. Lưu dấu tình trạng đồng bộ và tên hiển thị đã duyệt, so tại lần đọc cuối. Cần migration nhưng phát hiện thay đổi.
3. So toàn bộ lịch sử và chặn mọi tin đi mới. Chặn cả echo khi chưa phân biệt được nguồn.

## Quyết định

Chọn phương án 2 theo D-155. Sổ lưu dấu băm của tên hiển thị, cờ cắt lịch sử, con trỏ tải tiếp, mốc đồng bộ, thời điểm tin cuối và số lỗi đồng bộ liên tiếp. Truy vấn cuối so các trường này cùng nháp, đích và phiên bản tin đến. Thiếu dấu hoặc sai lệch thì dừng với `context_changed`.

## Hệ quả

Tin đi mới chưa phân biệt được echo và thao tác của nhân viên. Thay đổi sau lần đọc cuối không thể thu hồi yêu cầu đã ra mạng. Dừng outbound trước khi rollback runtime.

## Xác nhận và đọc lại

`tests/actions/dispatch-stale.test.ts` kiểm thay đổi trước lần đọc cuối và biên 100 tin. `tests/actions/request-send.integration.test.ts` kiểm thay đổi từ kết nối PostgreSQL khác. Đọc lại khi phân biệt được takeover hoặc thay đổi cách đồng bộ.
