# Đồng bộ bình luận SocialAPI

Phạm vi: nhập bình luận văn bản vào hộp thư F-003, theo tài khoản được kết nối; không gửi phản hồi. Trạng thái: đang triển khai, chưa xác minh bằng tài khoản thật.

## Hợp đồng đã đọc ngày 2026-12-03

- [Danh sách bài có bình luận](https://docs.social-api.ai/api-reference/inbox-comments/list-commented-posts) phân trang và sắp theo ngày đăng bài, không theo ngày bình luận. Mỗi bài mang `account_id`, `platform`, `platform_id`.
- [Danh sách bình luận của bài](https://docs.social-api.ai/api-reference/inbox-comments/list-comments-on-a-post) nhận `account_id`, ID bài của nền tảng và con trỏ riêng. ID và cursor là opaque. Không được dừng ở bài cũ: bài cũ có thể nhận bình luận mới.
- [Phân trang](https://docs.social-api.ai/guides/pagination) dùng `next_cursor`; phản hồi thiếu hoặc mâu thuẫn không được coi là đã đồng bộ xong.

## Thiết kế được chọn (D-064)

Mỗi tài khoản có trạng thái vòng quét: con trỏ trang bài hiện hành, danh sách ID bài trong trang đã chụp, vị trí bài và con trỏ bình luận của bài đó. Kích thước trang và số yêu cầu mỗi lượt có trần. Khi hết một trang bài, chuyển sang trang tiếp; hết danh sách thì bắt đầu vòng quét mới để phát hiện bình luận mới trên bài cũ. Cần báo `more` khi còn việc, không tuyên bố đã đủ lịch sử trong khi còn trang.

Đọc nhà cung cấp ngoài giao dịch. Dùng phiên bản checkpoint so sánh khi ghi; trong một giao dịch, kiểm phiên bản, nhập các mục idempotent theo tài khoản/loại/ID rồi cập nhật checkpoint. Nếu phiên bản đã đổi, rollback và thử lượt sau. Không giữ khoá DB trong khi gọi mạng; lỗi mạng, cursor sai hoặc một trang không hợp lệ không được tiến checkpoint. Migration mới phải có đường lùi. Mất hoặc hết hạn cursor phải báo lỗi và có đường khởi động lại vòng quét an toàn; dữ liệu đã nhập không bị ghi đè trạng thái xử lý.

ID là opaque và có thể dài hơn giới hạn một khóa B-tree PostgreSQL. Đã tái hiện trên PostgreSQL 16: bảng thử có khóa duy nhất `(account_id, kind, external_id)` từ chối ID 4.000 byte khó nén với SQLSTATE 54000. Không cắt ID để tránh va chạm; trước khi nối vào `inbox_items`, cần thiết kế định danh ổn định có kiểm va chạm, phù hợp cả webhook lẫn đồng bộ. Không bật support nếu chưa xử lý đường này.

Phân trang phía nhà cung cấp có thể thay đổi trong lúc quét; không khẳng định ảnh chụp nhất quán nếu API không cam kết. Vòng quét tiếp theo giảm nguy cơ bỏ sót, nhưng phải kiểm nghiệm thực tế về tính ổn định cursor và thời gian bao phủ. Không đặt cờ hỗ trợ comments trước khi toàn bộ luồng và kiểm thử hoàn tất.

## Các lát và kiểm chứng

1. Adapter đọc một trang bài và một trang bình luận: hợp đồng, lọc tài khoản/nền tảng, ID dài, timestamp có múi giờ, cursor thiếu/mâu thuẫn; chưa bật support.
2. Checkpoint và đồng bộ: nhiều trang ở cả hai cấp, bài cũ nhận bình luận mới, ngắt giữa chừng, lặp lại, lỗi từng trang, cursor lặp/hết hạn, hai lượt đồng thời, cô lập workspace/tài khoản; kiểm migration tiến/lùi. Việc ghi và checkpoint phải nguyên tử.
3. Nối ứng dụng, worker và chỉ báo bao phủ; kiểm E2E theo fixture. Kiểm thử đọc bằng tài khoản SocialAPI thử được chủ tài khoản ủy quyền, ghi bằng chứng không chứa khóa hay dữ liệu thật; không khẳng định tích hợp thật khi chưa thực hiện.
