---
status: accepted
implementation-status: in-progress
date: 2026-12-16
decision-makers: phiên chính (D-151, D-152)
consulted: docs/adr/0006-outbound-actions.md, docs/adr/0010-reliable-message-replies.md
informed: chủ dự án
---

# ADR-0013: Gắn ngữ cảnh và đích với yêu cầu gửi

## Bối cảnh và vấn đề

Test PostgreSQL cho thấy giao dịch ghi tin có thể bắt đầu trước nhưng commit sau lần duyệt. Thời điểm tạo tin không chứng minh thứ tự commit. Đích cũng có thể đổi sau khi duyệt. Quyết định này bổ sung ADR-0006 trong phạm vi kiểm ngữ cảnh trước gửi.

## Yếu tố quyết định

- Người dùng thấy đúng tin và người nhận khi duyệt.
- Thay đổi đã quan sát trước điểm kiểm cuối phải chặn gửi.
- Dữ liệu cũ thiếu bằng chứng phải được duyệt lại.
- Bảo toàn lịch sử và có đường lùi.

## Các phương án đã cân nhắc

1. Giữ mốc thời gian và chỉ so mã hội thoại bên ngoài. Dễ vận hành nhưng bỏ sót commit muộn và đổi tài khoản.
2. Gắn phiên bản tin đến cùng dấu đích vào bản duyệt và kiểm lại. Cần migration và khóa, phát hiện các thay đổi đã commit.
3. Lưu toàn bộ tập tin đã duyệt. So sánh trực tiếp nhưng tăng lưu trữ và xử lý dữ liệu cá nhân.

## Quyết định

Chọn phương án 2 theo D-151 và D-152. Trang hiển thị đích và lịch sử từ cùng ngữ cảnh tạo dấu duyệt. Server so lại ngữ cảnh khi xếp hàng. Mỗi lệnh thêm, sửa hoặc xóa tin đến tăng phiên bản hội thoại trong cùng giao dịch. Trước khi gọi nhà cung cấp, một truy vấn đọc nháp, đích và phiên bản tin. Thiếu dấu hoặc có sai lệch thì dừng để duyệt lại.

## Hệ quả

Điểm kiểm cuối không thể thu hồi yêu cầu đã ra mạng. Thứ tự khóa theo từng câu lệnh chưa chứng minh tránh deadlock giữa nhiều câu lệnh trong một giao dịch. Tình trạng đồng bộ sau xếp hàng còn thuộc D-155.

## Xác nhận

`tests/actions/dispatch-stale.test.ts`, `tests/actions/request-send.integration.test.ts` và `tests/conversations/page-send-note.test.ts` kiểm các nhánh trên với PGlite và PostgreSQL. F-003/AC-11 và AC-12 mô tả hành vi.

## Đường lùi và điều kiện đọc lại

Dừng worker và giữ `OUTBOUND_LIVE=false` trước khi rollback 0036, 0035, 0034 theo RUNBOOK. Không tự gửi lại hành động cũ. Đọc lại khi thay đổi mô hình gửi, cách đồng bộ hoặc phát hiện deadlock.
