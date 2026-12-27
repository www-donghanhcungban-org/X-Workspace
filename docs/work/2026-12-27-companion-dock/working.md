# X-Workspace Dock | Kế hoạch triển khai và nghiệm thu

Mốc thiết kế 27/12/2026, nền ed2df6cd. Phạm vi là thanh nổi tùy chọn cho Companion trên Windows 11 x64. Giữ giao diện gốc của Chrome và taskbar. Người dùng quyết định gửi ở trang hội thoại. Không cấp quyền đăng, gửi, xóa hay mở URL từ thanh.

| Bước | Hạng mục | Bằng chứng cần có | Đường lùi |
| --- | --- | --- | --- |
| 1 | Chốt mô hình. Phân biệt tín hiệu trong một lượt với nháp mở toàn workspace. Kiểm tra lưới 4–8 ô và giữ số ô do người dùng chọn. | Kiểm thử tình huống gối mép, chuyển lượt và đổi trang | Chạy không có --dock |
| 2 | Liên kết mã ô, vai và lý do dừng. Tạm dừng nhóm có quyền sở hữu, chờ agent tới điểm an toàn trước khi mở ô. | Test lệnh trùng, phiên cũ, tiếp quản giữa lượt, đóng và chuyển trang, phản hồi trễ | Dùng panel tại từng ô |
| 3 | Tiến trình con Rust, bản tin JSON có giới hạn. Thanh thu gọn, danh sách, điều khiển bàn phím, DPI và di chuyển màn hình. | Kiểm tra giao thức hai chiều, biên dịch Windows, bản xem thử không đăng nhập | Tắt riêng tiến trình con |
| 4 | Số liệu máy chủ chỉ đọc, lọc quyền ngay khi đọc, phân biệt 0 và mất kết nối. Kiểm nháp, gửi chưa rõ, tác vụ Hermes, hạn mức nếu đủ dữ liệu. | Kiểm thử cách ly workspace và quyền. Không chuyển văn bản khách hàng qua IPC | Ẩn tổng khi máy chủ cũ hoặc lỗi |
| 5 | Đóng gói và bàn giao. Kiểm trên Windows thật trước khi phát hành rộng. | Gate dự án, bản dựng, báo cáo kiểm thử. Đo tài nguyên riêng cho thanh và tổng Chrome + Node + Dock | Giữ mặc định tắt |

## Thử nghiệm sử dụng

1. So với tìm thủ công, dùng cùng 20 tình huống hoán đổi thứ tự các ô. Mục tiêu giảm 30% trung vị thời gian tìm đúng ô. Đếm sai ô độc lập với thời gian.
2. Lặp 100 tiếp quản cả lúc đang cuộn, bấm, cập nhật Chrome, đã đóng, hết quyền hoặc thay phiên. Không mở nhầm, không gửi tin. Thao tác đã phát không thể thu hồi, không xác nhận trạng thái ổn định khi chưa biết.
3. Dùng 4, 6, 8 ô ở 100%, 125%, 150%, hai màn hình, khóa/mở máy, tháo màn hình và ngắt proxy. Kiểm đọc tên nút với Narrator, Tab, Enter, Escape. Đóng thanh khi đã dừng nhóm và tiếp tục từ Chrome.
4. Trên cùng máy, chạy ba lần mỗi cấu hình có/không Dock. Sau khởi động đo 10 phút nghỉ. Mục tiêu cho Dock thu gọn là private bytes ≤ 50 MiB, CPU ≤ 0,5% một nhân, khởi động ≤ 500 ms, cập nhật p95 ≤ 250 ms và EXE ≤ 10 MB. Đây là ngưỡng đề xuất, cần đo riêng trên Windows.
5. Chỉ đưa ra bản phát hành sau khi kiểm tra dữ liệu thật theo ủy quyền, ký số và xét duyệt theo quy trình dự án. Bản thử dùng dữ liệu giả hoặc workspace thử nghiệm.

## Phân công và điều kiện hoàn thành

| Phần việc | Đầu ra cụ thể | Khi nào được chuyển bước |
| --- | --- | --- |
| Sản phẩm và giao diện | Ô thu gọn gồm số cửa sổ, số ô cần xem. Mở ra có vai, trạng thái và dấu › ở ô còn tiếp quản được. Giữ số cửa sổ đã chọn và báo khi chúng gối mép. | Người dùng phân biệt được số ô với tổng số nháp. Dùng được khi mất nguồn tổng. |
| Companion | Nối một bộ điều khiển vào mỗi phiên Chrome. Gắn trạng thái với mã phiên, số ô và phiên bản. Chờ agent dừng trước khi đưa ô lên. | Lệnh cũ, lệnh trùng, ô đã đóng, chuyển trang, lỗi, dừng riêng và mất kết nối đều có tình huống thử. Không mở URL từ lệnh. |
| Rust trên Windows | Dùng Win32, DWM, nút có tên và chế độ thử riêng. Đọc một dòng JSON tối đa 16 KiB. Hai chiều qua ống cha/con. | Dựng được EXE x64. Chạy Test.cmd trên Windows, kiểm khi thay DPI và chuyển màn hình. Đóng Chrome thì thanh tự thoát. |
| Web và dữ liệu | Cấp GET /app/{workspaceId}/dock qua cùng phiên và proxy của Chrome. Kiểm quyền trong giao dịch chỉ đọc. Mỗi nhóm đọc định kỳ 30 giây. | Một thành viên bị gỡ quyền không đọc được. Không có tên, nội dung, cookie, URL hoặc mã khách hàng trong bản tin. Không đếm kép nháp đã chuyển sang hàng gửi. |
| Kiểm thử và vận hành | Gói nội bộ với Node, thư viện đã khóa, giấy phép, hướng dẫn và bảng mã băm. | Xác minh mã băm và bản dựng. Trước khi phân phối rộng phải có kết quả thực tế trên Windows, kiểm thử độc lập ở đúng commit và phê duyệt phát hành. |

## Thứ tự triển khai

1. Dựng nhánh tính năng, kiểm tra định dạng, kiểu, unit test, hợp đồng OpenAPI, Next build, Cargo fmt, Clippy và bản dựng Release. Dùng `dock/package.py` để đóng gói. Không đưa profile Chrome hoặc cấu hình thật vào ZIP.
2. Thử Test.cmd và Demo.cmd trên máy Windows 11 x64. Đo thời gian mất từ khi bấm tới lúc làm việc được. Thời gian tạo cửa sổ do Test.cmd báo chỉ là một phần của thời gian này.
3. Dùng staging đã có đường GET. Thử song song một chủ sở hữu, một thành viên và một người đã bị gỡ quyền trong hai workspace thử. Không sửa dữ liệu thật. Tổng bị ẩn đúng quyền, không rơi về kết nối trực tiếp khi proxy hỏng.
4. Từ Start.cmd vào workspace thử với 4 ô trước, sau đó 6 và 8. Kiểm tra nháp, cảnh báo AI, lỗi bài đăng và đối soát. Dừng nhóm, gõ trong một ô rồi bật lại. Chỉ tiếp tục ở chính ô đó sau khi người dùng trả quyền.
5. Sau khi cả thử nghiệm sử dụng và cổng phát hành đạt, triển khai route web trước, sau đó mới mở lựa chọn Dock cho nhóm thí điểm. Khi có lấy nhầm ô, làm mất chữ đang gõ, lộ nội dung hoặc tự gửi, dừng thử nghiệm ngay. Giữ đầu ra chẩn đoán không có dữ liệu khách hàng.
6. Khi cần quay lại, đóng Dock rồi dùng bảng trong Chrome. Lần kế tiếp chạy Companion như cũ, bỏ cờ `--dock`. Có thể gỡ đường GET độc lập. Không cần phục hồi CSDL hoặc thay taskbar.

## Bằng chứng của bản 0.1.0

- Biên dịch chéo cho Windows x64. EXE 415.744 byte. ZIP 45.959.753 byte bao gồm Node.js 24.24.0 x64, mã Companion, thư viện runtime và giấy phép. Chrome tải riêng. SHA-256 của bản ZIP thử nghiệm là `195c15946d2eba1be412395c5e1a3fc725fd4a950ba725e9e6a76ef5ff110c05`. Mã băm thay đổi khi dựng lại.
- Đã giải nén, đối chiếu 1.809 tệp với danh mục mã băm và đối chiếu lại EXE, mã TypeScript với nguồn đã dựng. Đã nạp thử thư viện bằng Node trên Linux.
- Chạy 100 vòng lệnh mô phỏng cho mỗi cấu hình 4, 6, 8 ô trên mã đã đóng gói. 300 lần tiếp quản đúng đối tượng mô phỏng, 300 lệnh sai phiên bản bị từ chối, 300 lệnh trùng không chạy lại. 18 bản tin mẫu đi qua bộ đọc Rust trên Linux.
- Kiểm tra riêng F-012 bằng Chromium và máy chủ HTTP giả có xác thực mô phỏng. Thay tiến trình giao diện bằng bộ nhận trạng thái trong bài thử. Không dùng mật khẩu, API hay dữ liệu của khách hàng. Chưa đo hiệu năng Windows, chưa ký số và chưa phát hành chính thức.
- Kiểm tra tiếp quản trên Chromium 160 chạy ẩn trong Linux, với TypeScript giải nén từ ZIP và máy chủ cục bộ. Giả lập đầu nhận IPC của Dock. Chỉ bắt đầu khi đã có số tổng và toàn bộ ô ở trạng thái nghỉ ngoài giờ. Ở lượt k chọn ô 1 + ((5k + 1) mod N). Yêu cầu đúng phiên bản, đợi kết quả ok, kiểm duy nhất ô đích chuyển sang tiếp quản và document.hasFocus() là true, sau đó bấm Tiếp tục trên đúng thanh trong Chrome. Máy chủ đếm mọi phương thức khác GET.

| Số ô N | Lượt | Nhận sai tiêu điểm | Yêu cầu khác GET |
| --- | ---: | ---: | ---: |
| 4 | 32 | 0 | 0 |
| 6 | 36 | 0 | 0 |
| 8 | 32 | 0 | 0 |

Các số trên chỉ mô tả kịch bản nghỉ có kiểm soát. Chúng chưa kiểm chứng hành vi giành tiêu điểm của Windows khi anh đang gõ ở một ứng dụng khác, hay tình huống thao tác đang dở trên máy thật.
