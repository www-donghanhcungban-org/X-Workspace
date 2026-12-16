# Cuộc đua giữa kiểm ngữ cảnh và tin đến

Ngày 2026-12-16. Nhánh thử nghiệm `fix/reply-context-race-20261216` chưa hoàn tất, chưa được phát hành.

`requestSend` kiểm phiên bản ngữ cảnh trước khi ghi action. Mã trên `main` lấy mốc `max(messages.created_at)` khi ghi action. Kiểm thử trong `tests/actions/dispatch-stale.test.ts` chèn tin mới sau bước kiểm ngữ cảnh nhưng trước giao dịch ghi sổ: trên `main`, `dispatch` trả `sent` dù người duyệt chưa thấy tin đó.

Bản thử đọc mốc timestamp sớm đã qua ca trên nhưng không đủ: PostgreSQL `now()` lấy thời điểm bắt đầu giao dịch, không phải thứ tự commit. Kiểm thử `tin từ giao dịch bắt đầu trước nhưng commit sau khi xếp hàng phải chặn gửi` mở giao dịch ghi tin trước, xếp action trên kết nối khác, rồi commit tin; bản timestamp vẫn trả `sent`.

D-151 chọn bộ đếm phiên bản tin đến trên hội thoại, tăng nguyên tử trong cùng giao dịch ghi tin, lưu phiên bản trước khi dựng ngữ cảnh và so lại trước tác động. Phiên bản cũng được đưa vào dấu ngữ cảnh hiển thị: nếu tin cũ được đồng bộ sau lúc mở trang nhưng nằm ngoài 100 tin gần nhất, dấu cũ vẫn mất hiệu lực khi yêu cầu gửi. Bản thử migration 0034 có trigger, và ca commit muộn đã đạt trên PostgreSQL 16; action cũ thiếu phiên bản bị yêu cầu xem lại. D-152 gắn đích và coverage vào dấu, so lại đích trước gửi và hiển thị chính ngữ cảnh được duyệt; migration 0035 giữ dấu đích. Cần hoàn tất cổng tổng, kiểm khóa/deadlock, nghiệm thu và review độc lập. Không thể thu hồi một yêu cầu đã gửi ra mạng sau checkpoint; không tuyên bố đã giải quyết mọi cuộc đua trước khi có bằng chứng các phần trên.
