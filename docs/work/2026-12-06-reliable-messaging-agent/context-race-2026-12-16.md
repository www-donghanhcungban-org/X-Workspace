# Cuộc đua giữa kiểm ngữ cảnh và tin đến

Ngày 2026-12-16. Nhánh thử nghiệm `fix/reply-context-race-20261216` chưa hoàn tất, chưa được phát hành.

`requestSend` kiểm phiên bản ngữ cảnh trước khi ghi action. Mã trên `main` lấy mốc `max(messages.created_at)` khi ghi action. Kiểm thử trong `tests/actions/dispatch-stale.test.ts` chèn tin mới sau bước kiểm ngữ cảnh nhưng trước giao dịch ghi sổ: trên `main`, `dispatch` trả `sent` dù người duyệt chưa thấy tin đó.

Bản thử đọc mốc timestamp sớm đã qua ca trên nhưng không đủ: PostgreSQL `now()` lấy thời điểm bắt đầu giao dịch, không phải thứ tự commit. Kiểm thử `tin từ giao dịch bắt đầu trước nhưng commit sau khi xếp hàng phải chặn gửi` mở giao dịch ghi tin trước, xếp action trên kết nối khác, rồi commit tin; bản timestamp vẫn trả `sent`.

D-151 chọn bộ đếm phiên bản tin đến trên hội thoại, tăng nguyên tử trong cùng giao dịch ghi tin, lưu phiên bản trước khi dựng ngữ cảnh và so lại trước tác động. Phiên bản cũng được đưa vào dấu ngữ cảnh hiển thị: nếu tin cũ được đồng bộ sau lúc mở trang nhưng nằm ngoài 100 tin gần nhất, dấu cũ vẫn mất hiệu lực khi yêu cầu gửi. Bản thử migration 0034 có trigger, và ca commit muộn đã đạt trên PostgreSQL 16; action cũ thiếu phiên bản bị yêu cầu xem lại. D-152 gắn đích và coverage vào dấu, so lại đích trước gửi và hiển thị chính ngữ cảnh được duyệt; migration 0035 giữ dấu đích. Cần hoàn tất cổng tổng, kiểm khóa/deadlock, nghiệm thu và review độc lập. Không thể thu hồi một yêu cầu đã gửi ra mạng sau checkpoint; không tuyên bố đã giải quyết mọi cuộc đua trước khi có bằng chứng các phần trên.

Migration 0036 đang thử khóa theo thứ tự hội thoại ở mỗi câu lệnh, thay trigger theo từng dòng để tránh đảo thứ tự khi xóa một lô tin. Ngày 2026-12-16, PostgreSQL 16 với dữ liệu tổng hợp đạt ca hai lô xóa đồng thời và ca tin được thêm, đổi chiều, chuyển hội thoại, sửa và xóa; nhóm kiểm thử gửi tin, ngữ cảnh và rollback đạt 35 test trước khi bổ sung ca chuyển trạng thái. `bash .xtemplates/scripts/dev-task.sh gate-fast` với PostgreSQL thử đạt 2.747 test, một lỗi dự kiến và một test bỏ qua (exit 0). Thứ tự khóa này không chứng minh tránh deadlock giữa nhiều câu lệnh trong cùng các giao dịch khác nhau; còn cần review độc lập và kiểm lại trên nền cuối trước khi tích hợp.

**Kiểm lại ngay trước khi gửi.** Thử đổi người nhận hoặc ghi thêm tin khách sau khi chọn nhà cung cấp,
ngay trước lần đọc cuối. Khi chỉ kiểm lại trạng thái nháp, cả hai ca đều gọi gửi một lần dù thay đổi đã
commit. Nay cùng một truy vấn đọc nháp, tài khoản, kết nối, hội thoại và phiên bản tin đến. Đối chiếu
với bản duyệt và kết nối vừa giải mã trước khi gọi mạng. Test `tests/actions/dispatch-stale.test.ts`
kiểm số lần gọi bằng 0 và mã nguyên nhân. Chưa xử lý biến động trạng thái đồng bộ sau khi xếp hàng ở
lát này. Giới hạn về thay đổi sau lần đọc cuối và về khóa giữa nhiều câu lệnh vẫn còn.


Review #191 tái hiện deadlock PostgreSQL giữa xóa hội thoại và dọn tin hết hạn. Retention nay khóa hội thoại theo thứ tự trước khi xóa tin. Test hai kết nối đỏ trước sửa và đạt sau sửa. Thay đổi tin đã commit trước checkpoint xếp hàng nay trả lỗi thay vì xếp hàng, còn worker vẫn kiểm lại trước tác động.
