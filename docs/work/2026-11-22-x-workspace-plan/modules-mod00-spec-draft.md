# Dự thảo đặc tả MOD-00 — bật/tắt module theo workspace

Trạng thái: dự thảo chuẩn bị `F-006`; chưa triển khai và chưa là bằng chứng nghiệm thu. Kế hoạch chi tiết và ADR-0009 đang được đưa vào nhánh kế hoạch module.

## Phạm vi và thứ tự bàn giao

MOD-00 chỉ tạo cơ chế điều khiển; không tuyên bố 30 module tương lai đã có chức năng. Chia thành các lát nhỏ, mỗi lát giữ hành vi hiện tại cho workspace cũ:

1. Đặc tả F-006, cập nhật phạm vi sau MVP và quyết định kiến trúc; đặt tiêu chí và test theo từng lát.
2. Registry định danh ổn định, kiểm module và phụ thuộc, migration `workspace_features` thuận/nghịch cùng dữ liệu tổng hợp; chưa gắn công tắc vào màn hình hiện có.
3. Dịch vụ đọc/ghi theo workspace: kiểm thành viên và quyền ở server, khóa khi cập nhật, ghi audit trong cùng giao dịch; owner quản lý module nhạy cảm, admin/owner quản lý module thường.
4. Cổng thực thi theo từng module hiện có: route/action/job và lọc truy xuất/AI; mỗi module chỉ công bố có thể tắt sau khi toàn bộ đường đọc và tác động của nó được bảo vệ và kiểm thử.
5. Giao diện quản lý và nghiệm thu từ trình duyệt. Module chưa nối đủ các hàng rào không được hiện là có thể tắt.

## Hợp đồng cần bảo vệ

- Mặc định module hiện có hoạt động cho workspace cũ và mới; module tương lai mặc định tắt. Cờ hệ thống không được âm thầm vô hiệu hóa luồng MVP khi nâng cấp.
- Hai workspace và các vai member/admin/owner phải được kiểm ở server; không tin ID workspace, module hoặc cấu hình do máy khách gửi.
- Tắt không xóa dữ liệu. Lọc tìm kiếm và nguồn AI trước khi trả kết quả; không chỉ ẩn menu. Cấm thay đổi tính năng khi module phụ thuộc đang bật; kiểm chu trình phụ thuộc tại registry.
- Ghi thay đổi và audit trong cùng giao dịch. Hai yêu cầu đồng thời phải có thứ tự rõ ràng; lỗi ghi audit phải rollback thay đổi. Không ghi bí mật hay cấu hình nhạy cảm vào audit.
- Job kiểm trạng thái trước từng tác động ra ngoài; không khẳng định thu hồi được hành động đã gửi. Bỏ qua job chưa bắt đầu mà không tạo retry vô hạn.
- Webhook sau khi tắt bị chặn ở server; hủy đăng ký từ xa có trạng thái riêng và retry an toàn, không được giả định thành công khi mất mạng.
- Thiếu giá trị, module không biết, cấu hình sai, tham chiếu phụ thuộc thiếu hoặc không hợp lệ phải bị từ chối an toàn; không để giá trị rỗng mặc định bật module mới.
- Migration phải giữ dữ liệu hiện có, có đường lùi đã thử trên dữ liệu tổng hợp; thay đổi không làm giảm cổng chất lượng hoặc phạm vi phân quyền hiện tại.

## Nghiệm thu cần chuyển vào F-006

Kiểm độc lập ma trận quyền và cô lập hai workspace; module nhạy cảm chỉ owner sửa; cờ hệ thống chặn cả owner; kiểm cấu hình và chu trình; kiểm xử lý đồng thời và audit; module tắt không lộ qua route, action, job, tìm kiếm hoặc AI; kiểm job đã gửi và hủy webhook lỗi; kiểm migration tiến/lùi trên dữ liệu và hành vi workspace cũ. UI phải qua kiểm tương phản theo DESIGN.md và E2E.

Các kết nối KiotViet/Haravan, dữ liệu thật, tuyển dụng và lương không nằm trong lát nền; chỉ nghiệm thu tích hợp thật khi có tài khoản thử và quyền tương ứng. Tài liệu pháp lý nguồn thứ cấp trong nhánh kế hoạch chưa đủ để xác nhận tuân thủ production.

## Đối chiếu nguồn pháp lý — 2026-12-04

Cổng văn bản Chính phủ xác nhận ngày hiệu lực của [Luật AI 134/2025/QH15](https://vanban.chinhphu.vn/?classid=1&docid=216334&pageid=27160&typegroupid=3) là 01/03/2026, [Luật Thương mại điện tử 122/2025/QH15](https://vanban.chinhphu.vn/?docid=216503&pageid=27160) là 01/07/2026 và [Nghị định 356/2025/NĐ-CP](https://vanban.chinhphu.vn/?docid=216387&pageid=27160) là 01/01/2026. Có thêm [Nghị định 142/2026/NĐ-CP](https://vanban.chinhphu.vn/?classid=1&docid=218029&pageid=27160&typegroupid=4) về Luật AI và [Nghị định 248/2026/NĐ-CP](https://vanban.chinhphu.vn/?docid=218747&pageid=27160) về Luật Thương mại điện tử. Việc đối chiếu này mới xác minh danh mục/ngày hiệu lực, chưa đối chiếu điều khoản cụ thể hay đủ để kết luận tuân thủ; phải rà văn bản gốc trước từng module liên quan.
