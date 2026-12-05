# RET-01 — đặc tả nháp danh mục cửa hàng và phạm vi truy cập

Trạng thái: nháp nghiên cứu cho lát M1; chưa là spec F-NNN được duyệt, chưa có triển khai và chưa đóng RET-01. Nguồn: `working.md` mục M1 và D-071. Chỉ chuyển sang spec đã duyệt sau khi có tiêu chí, test nghiệm thu tương ứng và thay đổi phạm vi theo `SCOPE.md`.

## Mục tiêu và phạm vi

Một workspace quản lý danh mục vùng, cửa hàng và kênh bán hàng; người vận hành được phân quyền theo vùng hoặc cửa hàng. Owner/admin quản trị danh mục và các gán trong workspace; thành viên thông thường mặc định không thấy dữ liệu cửa hàng, chỉ có phạm vi được gán rõ ràng (D-071). Đây là lớp phân quyền dữ liệu cho các lát bán hàng sau, không đồng nghĩa đã có số liệu POS, tích hợp nhà cung cấp hoặc module bật/tắt hoàn chỉnh.

Mỗi bản ghi vùng, cửa hàng, kênh và gán phạm vi thuộc đúng một workspace. Cửa hàng thuộc tối đa một vùng trong cùng workspace; quan hệ với kênh phải lưu rõ theo workspace. Tên và mã nghiệp vụ được chuẩn hoá ở server, có giới hạn, không dùng làm định danh toàn cục. Không thu thập thông tin khách hàng hoặc hồ sơ nhân sự trong lát này.

## Điều kiện hành vi cần nghiệm thu

1. **Danh mục và giới hạn**: owner/admin có thể tạo, sửa, xem và ngừng hoạt động vùng, cửa hàng và kênh của workspace mình. Tên/mã rỗng hoặc quá dài bị từ chối; mã trùng sau chuẩn hoá trong cùng loại và workspace bị từ chối. Mã giống nhau ở workspace khác không gây xung đột.
2. **Liên kết cùng workspace**: chỉ được gắn cửa hàng vào vùng và kênh thuộc cùng workspace. ID không tồn tại hoặc thuộc workspace khác bị từ chối mà không làm lộ thông tin của workspace khác. Không được tạo liên kết mồ côi khi có lỗi giữa chừng.
3. **Gán quyền có kiểm soát**: owner/admin có thể gán hoặc thu hồi phạm vi vùng hay cửa hàng cho một thành viên hiện tại của workspace; gán trùng phải lũy đẳng. Thành viên không tự cấp hoặc mở rộng quyền, không dùng ID của workspace khác. Các thao tác thay đổi danh mục và gán quyền có audit trong cùng giao dịch, không ghi nội dung nhạy cảm.
4. **Phạm vi đọc**: thành viên chỉ nhìn thấy cửa hàng được gán trực tiếp hoặc thuộc vùng được gán, cùng thông tin vùng/kênh cần để hiểu các cửa hàng đó. Nhiều phạm vi lấy hợp, không nhân đôi kết quả; thành viên không có gán nhận danh sách rỗng. Owner/admin thấy toàn bộ trong workspace của mình. Quy tắc áp dụng tại dịch vụ/server, không dựa vào ẩn giao diện.
5. **Thay đổi và thu hồi**: chuyển cửa hàng sang vùng khác làm phạm vi theo vùng được đánh giá theo vị trí mới; gán trực tiếp còn hiệu lực. Thu hồi gán, gỡ thành viên hoặc hạ quyền phải có hiệu lực ở yêu cầu sau; giao dịch sửa dữ liệu và thay đổi gán đồng thời không được xác nhận ghi sau khi quyền đã bị thu hồi. Cần test hai thứ tự tranh chấp trên PostgreSQL thật.
6. **Lịch sử**: ngừng hoạt động không xóa danh mục, số liệu hoặc lịch sử và không cho tạo liên kết nghiệp vụ mới tới bản ghi ngừng hoạt động. Các lát dữ liệu sau phải định nghĩa rõ quyền xem lịch sử và xoá/xuất theo workspace; không dùng xoá cứng để lách bảo toàn dữ liệu.
7. **Tính toàn vẹn và lỗi**: lặp yêu cầu tạo/gán có cùng khóa lũy đẳng không tạo trùng; khóa tái sử dụng với nội dung khác bị từ chối. Mất kết nối trước khi giao dịch hoàn tất không để lại nửa thay đổi; retry có kết quả xác định. Ràng buộc DB và kiểm server cùng bảo vệ trường hợp song song.
8. **Tách module**: chưa cho phép bật module `retail.stores` hay truy cập qua route/job cho đến khi registry, dịch vụ, quyền và giao diện được nối, kiểm và cổng MOD-00 cho phép. D-068 vẫn giữ với module lõi; không đưa dữ liệu thật vào bản thử chưa được ủy quyền.

## Phác thảo dữ liệu cần kiểm chứng

- `retail_regions`, `retail_stores`, `retail_channels`: UUID nội bộ, workspace, mã/tên chuẩn hoá, trạng thái, thời điểm tạo/cập nhật UTC; mã duy nhất theo workspace và loại.
- Quan hệ store–channel và gán user–region/user–store: ràng buộc khoá kép bao gồm workspace để DB từ chối liên kết xuyên tenant. Danh tính user phải là thành viên hiện tại khi gán và tại lúc truy cập.
- Không lưu bí mật, số liệu tiền hoặc cấu hình nhà cung cấp. Bảng dữ liệu bán hàng và quy tắc tiền số nguyên thuộc RET-02/RET-10.

## Kiểm và phụ thuộc trước khi bắt đầu code

- Viết spec F-NNN chính thức, dòng PROJECT/SCOPE và các test nghiệm thu độc lập gắn ID AC; kiểm người ngoài, ID xuyên workspace, giới hạn danh sách, gán trùng, thu hồi và chuyển vùng đồng thời.
- Quy định chính xác API/route, khoá lũy đẳng, giới hạn tên/mã, cách hiển thị và vòng đời bản ghi; kiểm migration tiến/lùi trên dữ liệu tổng hợp, bảo toàn bảng cũ và nêu rủi ro dữ liệu tạo sau migration.
- Bảo vệ mọi truy vấn bán hàng, tìm kiếm, export và tác vụ nền phát sinh từ các module sau bằng cùng phép kiểm phạm vi; không suy ra an toàn từ test riêng của danh mục.
- Hoàn tất hoặc chứng minh cơ chế module cần thiết trước khi cho bật hoặc dùng với dữ liệu thật. Không mô tả bản nháp này là nghiệm thu vận hành hay tuân thủ.
